//! 认证服务：后台登录、令牌刷新、密码管理。
//! 对应原 Java `AdminUserServiceImpl.login` + Spring Security 过滤器链。

use std::sync::Arc;

use nextrade_common::config::JwtConfig;
use nextrade_core::entities::AdminUser;
use nextrade_core::models::{LoginDTO, LoginVO, MobileLoginDTO};
use nextrade_core::{Error, Result};
use nextrade_infrastructure::cache::CacheService;
use nextrade_infrastructure::db::Repositories;
use nextrade_security::{
    hash_password, validate_password_not_reused, validate_password_strength, verify_password,
    JwtService,
};
use validator::Validate;

use crate::identity::permission::is_shop_family_type;
use crate::identity::two_factor::{CodeType, OwnerType, TwoFactorService};

/// 后台登录结果：直接签发，或需要两步验证（v6 `needTwoFactor` 挑战）。
pub enum AdminLoginOutcome {
    Session(LoginVO),
    TwoFactorChallenge { ticket: String },
}
use crate::system::account_security;

pub struct AuthService {
    repos: Arc<Repositories>,
    jwt: Arc<JwtService>,
    jwt_cfg: JwtConfig,
    cache: Option<CacheService>,
}

impl AuthService {
    pub fn new(
        repos: Arc<Repositories>,
        jwt: Arc<JwtService>,
        jwt_cfg: JwtConfig,
        cache: Option<CacheService>,
    ) -> Self {
        Self {
            repos,
            jwt,
            jwt_cfg,
            cache,
        }
    }

    /// 后台登录：校验参数 → 查用户 → 校验密码 → 签发令牌。
    pub async fn login(&self, dto: &LoginDTO, client_ip: &str) -> Result<AdminLoginOutcome> {
        dto.validate()
            .map_err(|e| Error::Validation(e.to_string()))?;

        // 失败次数达到阈值时要求滑块验证码（Java `CaptchaHandler` + `ERROR_THRESHOLD`）
        crate::system::captcha::validate_login_captcha(
            &dto.username,
            dto.captcha_verification.as_deref(),
        )?;

        let user = self
            .repos
            .identity
            .auth
            .find_by_username(&dto.username)
            .await?
            .ok_or_else(|| Error::biz(400, "用户名或密码错误"))?;

        if !user.is_active_admin() {
            return Err(Error::biz(403, "账号已被停用"));
        }

        // 账号安全（我方新增）：密码登录失败计数与临时锁定，作用域 admin
        // 覆盖平台 / 商家 / 供应商全部后台账号（共用本认证链）。锁定中
        // 直接拒绝（即使密码正确）；与既有滑块验证码计数并行不悖（后者
        // 仍按进程内计数触发验证码）。缓存故障放行，密码校验本身仍在。
        let sec = account_security::load_settings(&self.repos).await;
        let cache = self
            .cache
            .clone()
            .unwrap_or_else(|| nextrade_infrastructure::cache::get_cache().clone());
        if let Some(remaining) =
            account_security::guard_locked(&cache, account_security::SCOPE_ADMIN, user.admin_id, &sec)
                .await
        {
            return Err(account_security::locked_error(remaining));
        }

        let hash = user.password.as_str();
        if !verify_password(&dto.password, hash)? {
            let count = crate::system::captcha::increment_login_error(&dto.username);
            tracing::warn!(
                "登录失败: username={}, ip={}, fail_count={}",
                dto.username,
                client_ip,
                count
            );
            if let Some(remaining) = account_security::note_failure(
                &cache,
                account_security::SCOPE_ADMIN,
                user.admin_id,
                &sec,
            )
            .await
            {
                return Err(account_security::locked_error(remaining));
            }
            return Err(Error::biz(400, "用户名或密码错误"));
        }
        crate::system::captcha::reset_login_error(&dto.username);
        account_security::note_success(&cache, account_security::SCOPE_ADMIN, user.admin_id).await;

        self.first_factor_success(&user, "password", client_ip).await
    }

    /// 后台手机验证码登录。
    ///
    /// 验证码由 `POST /adminapi/login/sendMobileCode` 写入缓存
    /// `login + mobile`，与 Java `SmsCodeAuthenticationProvider` 一致。
    pub async fn login_mobile(&self, dto: &MobileLoginDTO, client_ip: &str) -> Result<AdminLoginOutcome> {
        dto.validate()
            .map_err(|e| Error::Validation(e.to_string()))?;

        let mobile = dto.mobile.trim();
        let code = dto.mobile_code.trim();
        if mobile.is_empty() || code.is_empty() {
            return Err(Error::biz(400, "手机号或验证码不能为空"));
        }

        let cache = self
            .cache
            .as_ref()
            .ok_or_else(|| Error::biz(1001, "验证码服务不可用，请稍后重试"))?;
        let key = format!("login{mobile}");
        // AUTH-002：验证码一次性原子消费——值匹配才删除
        // （consume_matching_json：Redis Lua / 内存锁内比对+删除），
        // 并发同码只允许一个请求成功，不再 GET→比对→DEL 分离消费。
        // 消费先于账号查询：校验失败（未绑定/已停用）不退回验证码，
        // 与会员侧 consume_member_sms_code 的先消费口径一致。
        if !cache.consume_matching_json(&key, code).await? {
            return Err(Error::biz(400, "验证码错误或已过期"));
        }

        let user = self
            .repos
            .identity
            .auth
            .find_by_mobile(mobile)
            .await?
            .ok_or_else(|| Error::biz(400, "该手机号未绑定后台账号"))?;

        if !user.is_active_admin() {
            return Err(Error::biz(403, "账号已被停用"));
        }

        self.first_factor_success(&user, "mobile", client_ip).await
    }

    /// 第一因素通过：已绑定且开关开启时先发两步验证 ticket，不签发令牌
    /// （v6 `AdminLoginSessionIssuer.onFirstFactorSuccess`）；否则直接签发。
    async fn first_factor_success(
        &self,
        user: &AdminUser,
        login_type: &str,
        client_ip: &str,
    ) -> Result<AdminLoginOutcome> {
        let two_factor = TwoFactorService::new(self.repos.clone());
        if two_factor.is_required(OwnerType::Admin, user.admin_id).await {
            let ticket = two_factor
                .create_login_ticket(OwnerType::Admin, user.admin_id, &user.username, login_type)
                .await?;
            return Ok(AdminLoginOutcome::TwoFactorChallenge { ticket });
        }
        Ok(AdminLoginOutcome::Session(
            self.issue_for_user(user, client_ip).await?,
        ))
    }

    /// 登录第二步验证（v6 `POST /adminapi/login/twoFactorVerify`）：
    /// 兑换 ticket 后复核账号仍启用且身份未变，再签发令牌。
    pub async fn login_two_factor_verify(
        &self,
        ticket: &str,
        code: &str,
        code_type: Option<&str>,
        client_ip: &str,
    ) -> Result<LoginVO> {
        let two_factor = TwoFactorService::new(self.repos.clone());
        let login = two_factor
            .redeem_login_ticket(ticket, code, CodeType::parse(code_type)?, OwnerType::Admin)
            .await?;
        let user = self
            .repos
            .identity
            .auth
            .find_by_id(login.owner_id)
            .await?
            .ok_or_else(|| Error::biz(400, "账号已变更，请重新登录"))?;
        if user.username != login.username {
            return Err(Error::biz(400, "账号已变更，请重新登录"));
        }
        if !user.is_active_admin() {
            return Err(Error::biz(403, "账号已被停用"));
        }
        self.issue_for_user(&user, client_ip).await
    }

    /// 登录签发时的店铺作用域（选项 B：登录派生默认店）。
    ///
    /// - 账号列 `admin_user.shop_id > 0` 时直接采用（历史口径）；
    /// - 店铺型账号列为空时按绑定表派生：启用绑定（`is_using = 0`）中取
    ///   第一条（仓储已按店主优先排序），即店主的唯一店；
    /// - 平台 / 供应商账号不派生（平台账号在绑定表里也有行，绝不能因此
    ///   被写上店铺作用域）。
    ///
    /// 生产现状下商家账号与绑定 `is_using` 全为 1（口径待单独批准的数据
    /// 修正），派生恒为空——仅部署本代码不会提前打开商家登录与作用域。
    async fn resolve_login_shop_scope(&self, user: &AdminUser) -> Result<Option<i32>> {
        if user.shop_id > 0 {
            return Ok(Some(user.shop_id));
        }
        if !is_shop_family_type(&user.admin_type) {
            return Ok(None);
        }
        let bindings = self
            .repos
            .merchant
            .shop_manage
            .find_admin_bindings(user.admin_id)
            .await?;
        Ok(bindings
            .into_iter()
            .find(|b| b.is_using == 0 && b.shop_id > 0)
            .map(|b| b.shop_id))
    }

    /// 登录成功后统一签发令牌、写登录日志。
    async fn issue_for_user(&self, user: &AdminUser, _client_ip: &str) -> Result<LoginVO> {
        let scoped_shop_id = self.resolve_login_shop_scope(user).await?;
        // 供应商/供货商账号的租户 ID 存在 admin_user.suppliers_id；店铺账号存 shop_id。
        let scoped_vendor_id = match user.admin_type.as_str() {
            "vendor" | "suppliers" if user.suppliers_id > 0 => Some(user.suppliers_id),
            _ => None,
        };

        let (access, refresh, expires_in) = self.jwt.issue_pair_with_tenant(
            user.admin_id.to_string(),
            user.username.clone(),
            Some(user.role_id),
            Some(user.admin_type.clone()),
            scoped_shop_id,
            scoped_vendor_id,
        )?;

        let log_info = format!("管理员登录:{}", user.username);
        let admin_log = crate::identity::admin_log::AdminLogService::new(self.repos.clone());
        let (scope_type, scope_id) = match scoped_shop_id {
            Some(id) if is_shop_family_type(&user.admin_type) => ("shop", id),
            _ => ("admin", 0),
        };
        let _ = admin_log
            .record_log(user.admin_id, scope_type, scope_id, &log_info, None, None)
            .await;

        tracing::info!(
            "管理员登录成功: {} ({}, shop_id={:?})",
            user.username,
            user.admin_id,
            scoped_shop_id
        );

        Ok(LoginVO {
            token: access.clone(),
            admin_type: Some(user.admin_type.clone()),
            access_token: access,
            refresh_token: refresh,
            token_type: "Bearer".into(),
            expires_in,
            admin_id: user.admin_id,
            username: user.username.clone(),
        })
    }

    /// 选店（choose）后换发带店铺作用域的令牌对（选项 A：切换即换发）。
    ///
    /// 与登录签发同一出口；在此重新加载账号并复核启用状态与绑定有效性
    /// （纵深防御，不单信调用方的校验结果）。角色取 choose 解析出的绑定
    /// 角色（无效时回退账号自身角色）。刷新链原样复制 claims，作用域在
    /// 令牌有效期内保持；绑定被停用/解绑后旧令牌的残留窗口与一切 JWT
    /// 方案相同（TTL 内有效）。
    ///
    /// # Errors
    /// 账号不存在 / 已停用、无绑定或绑定已停用、签发失败。
    pub async fn reissue_scoped_token(
        &self,
        admin_id: i32,
        shop_id: i32,
        role_id: Option<i32>,
    ) -> Result<LoginVO> {
        let user = self
            .repos
            .identity
            .auth
            .find_by_id(admin_id)
            .await?
            .ok_or_else(|| Error::biz(400, "管理员不存在"))?;
        if !user.is_active_admin() {
            return Err(Error::biz(403, "账号已被停用"));
        }
        let binding = self
            .repos
            .merchant
            .shop_manage
            .find_admin_shop_binding(shop_id, admin_id)
            .await?
            .ok_or_else(|| Error::biz_msg("没有此店铺权限"))?;
        if binding.is_using != 0 {
            return Err(Error::biz_msg("用户已经被禁用"));
        }
        let role = role_id.filter(|r| *r > 0).or(Some(user.role_id));
        let (access, refresh, expires_in) = self.jwt.issue_pair_with_tenant(
            user.admin_id.to_string(),
            user.username.clone(),
            role,
            Some(user.admin_type.clone()),
            Some(shop_id),
            None,
        )?;
        tracing::info!(
            "选店换发作用域令牌: {} ({}, shop_id={})",
            user.username,
            user.admin_id,
            shop_id
        );
        Ok(LoginVO {
            token: access.clone(),
            admin_type: Some(user.admin_type.clone()),
            access_token: access,
            refresh_token: refresh,
            token_type: "Bearer".into(),
            expires_in,
            admin_id: user.admin_id,
            username: user.username.clone(),
        })
    }

    /// 刷新访问令牌：校验刷新令牌 → 复核账号状态 → 消费旧令牌 → 重新签发。
    ///
    /// AUTH-001：刷新必须重新读取账号并确认仍启用（停用/删除后旧
    /// refresh token 立即失效，不再仅凭旧 claims 续签）；旧 refresh
    /// token 在签发新对时同步吊销（一次性消费 + 轮换，重放旧 token
    /// 将被拒绝）。吊销表为进程内实现（`token_revocation`，与登出
    /// 吊销同一张表、由 `require_auth` 校验），多实例部署需换共享
    /// 存储，属已知边界。店铺/供应商作用域沿用旧令牌声明（选店会话
    /// 上下文，账号记录本身无法重建），其余身份字段（用户名/角色/
    /// 类型）一律取最新账号记录。
    pub async fn refresh(&self, refresh_token: &str) -> Result<LoginVO> {
        if nextrade_security::token_revocation::is_revoked(refresh_token) {
            return Err(Error::Unauthorized("登录已失效，请重新登录".into()));
        }
        let claims = self.jwt.decode(refresh_token)?;
        if claims.ttype != nextrade_security::jwt::TokenType::Refresh {
            return Err(Error::Unauthorized("需要刷新令牌".into()));
        }
        let admin_id = claims
            .sub
            .parse::<i32>()
            .map_err(|_| Error::Unauthorized("令牌主体无效".into()))?;
        let user = self
            .repos
            .identity
            .auth
            .find_by_id(admin_id)
            .await?
            .ok_or_else(|| Error::Unauthorized("账号不存在".into()))?;
        if !user.is_active_admin() {
            return Err(Error::biz(403, "账号已被停用"));
        }
        // 一次性消费旧 refresh token（轮换）：同一 token 不得再次刷新。
        nextrade_security::token_revocation::revoke(refresh_token, claims.exp);
        let (access, refresh, expires_in) = self.jwt.issue_pair_with_tenant(
            user.admin_id.to_string(),
            user.username.clone(),
            Some(user.role_id),
            Some(user.admin_type.clone()),
            claims.shop_id,
            claims.vendor_id,
        )?;
        Ok(LoginVO {
            token: access.clone(),
            admin_type: Some(user.admin_type.clone()),
            access_token: access,
            refresh_token: refresh,
            token_type: "Bearer".into(),
            expires_in,
            admin_id: user.admin_id,
            username: user.username,
        })
    }

    /// 修改密码（校验旧密码）。
    pub async fn change_password(
        &self,
        admin_id: i32,
        old_password: &str,
        new_password: &str,
    ) -> Result<()> {
        // 服务端密码强度（账号安全批，我方新增）：替代原「长度 ≥ 6」
        // 弱校验，与前台既有规则同规。
        validate_password_strength(new_password)?;
        let user = self
            .repos
            .identity
            .auth
            .find_by_id(admin_id)
            .await?
            .ok_or_else(|| Error::NotFound("管理员不存在".into()))?;
        let hash = user.password.as_str();
        if !verify_password(old_password, hash)? {
            return Err(Error::biz(400, "原密码错误"));
        }
        // 禁复用：新密码不得与当前密码相同（账号安全批，我方新增）。
        validate_password_not_reused(new_password, hash)?;
        let new_hash = hash_password(new_password)?;
        self.repos
            .identity
            .auth
            .update_password(admin_id, &new_hash)
            .await?;
        tracing::info!("管理员修改密码成功: {admin_id}");
        Ok(())
    }

    /// 根据访问令牌解析当前管理员（供中间件/handler 使用）。
    pub fn current_admin(&self, authorization: Option<&str>) -> Result<AdminUserClaims> {
        let claims = self.jwt.from_authorization(authorization)?;
        let admin_id = claims
            .sub
            .parse::<i32>()
            .map_err(|_| Error::Unauthorized("令牌主体无效".into()))?;
        Ok(AdminUserClaims {
            admin_id,
            username: claims.usr,
            role_id: claims.role,
            admin_type: claims.typ,
        })
    }

    /// 后台用户分页（管理后台列表）。
    pub async fn list_admin_users(
        &self,
        keyword: Option<&str>,
        admin_type: Option<&str>,
        page: &nextrade_core::types::PageQuery,
    ) -> Result<(u64, Vec<AdminUser>)> {
        let (size, _) = page.limit_offset();
        self.repos
            .identity
            .auth
            .paginate(keyword, admin_type, page.page as i64, size)
            .await
    }

    /// JWT 配置（供上层注入）。
    pub fn jwt(&self) -> &JwtService {
        &self.jwt
    }

    #[allow(dead_code)]
    fn jwt_cfg(&self) -> &JwtConfig {
        &self.jwt_cfg
    }
}

/// 已认证的管理员身份。
#[derive(Debug, Clone)]
pub struct AdminUserClaims {
    pub admin_id: i32,
    pub username: String,
    pub role_id: Option<i32>,
    pub admin_type: Option<String>,
}
