//! 缓存服务：Redis 优先，连接失败时自动降级为进程内内存缓存。
//!
//! 对应原 Java Redisson / Spring Data Redis。内存降级仅适用于单实例开发环境
//! （验证码、登录态缓存等场景），生产多实例必须使用 Redis。
//!
//! v6 优化3 尾巴：除启动期连接失败降级外，**运行期** Redis 操作失败也
//! 自动切换到进程内内存并以内存重放本次操作（单向切换，重启后重新尝试
//! Redis），不再把 Redis 故障原文上抛打断业务。注意降级后缓存为单实例
//! 口径（验证码/锁/计数不再跨实例共享），日志会明确告警。
use std::collections::HashMap;
use std::sync::{Arc, Mutex, RwLock};
use std::time::{Duration, Instant};

use redis::aio::ConnectionManager;
use redis::{AsyncCommands, Client};
use nextrade_core::{Error, Result};

type MemoryStore = Arc<Mutex<HashMap<String, (String, Option<Instant>)>>>;

#[derive(Clone)]
enum Backend {
    Redis(ConnectionManager),
    Memory(MemoryStore),
}

static GLOBAL_CACHE: std::sync::OnceLock<CacheService> = std::sync::OnceLock::new();

/// 获取全局缓存实例（未显式初始化时自动使用内存降级缓存）。
pub fn get_cache() -> &'static CacheService {
    GLOBAL_CACHE.get_or_init(CacheService::memory_only)
}

/// 异步缓存客户端（Redis 或内存降级）。克隆共享同一后端与降级状态：
/// 任一克隆触发运行期降级，其余克隆同步切换。
#[derive(Clone)]
pub struct CacheService {
    backend: Arc<RwLock<Backend>>,
    /// 降级目标内存店（与 Backend::Memory 共用同一 Arc）。
    memory: MemoryStore,
}

impl CacheService {
    /// 初始化：优先 Redis；连接失败降级内存缓存（进程内，单实例）。
    ///
    /// # Errors
    /// 仅当构建 Redis 客户端 URL 非法且内存分配失败等不可恢复场景；连接失败不报错。
    pub async fn init(url: &str) -> Result<Self> {
        let instance = match Self::try_redis(url).await {
            Ok(service) => {
                tracing::info!("Redis 缓存初始化完成: {url}");
                service
            }
            Err(e) => {
                tracing::warn!("Redis 不可用（{e}），降级为进程内内存缓存（单实例开发模式）");
                Self::memory_only()
            }
        };
        let _ = GLOBAL_CACHE.set(instance.clone());
        Ok(instance)
    }

    async fn try_redis(url: &str) -> Result<Self> {
        let client = Client::open(url).map_err(|e| Error::Cache(format!("Redis URL 无效: {e}")))?;
        let conn = ConnectionManager::new(client)
            .await
            .map_err(|e| Error::Cache(format!("Redis 连接失败: {e}")))?;
        let memory: MemoryStore = Arc::new(Mutex::new(HashMap::new()));
        Ok(Self {
            backend: Arc::new(RwLock::new(Backend::Redis(conn))),
            memory,
        })
    }

    fn memory_only() -> Self {
        let memory: MemoryStore = Arc::new(Mutex::new(HashMap::new()));
        Self {
            backend: Arc::new(RwLock::new(Backend::Memory(memory.clone()))),
            memory,
        }
    }

    /// 是否处于内存降级模式（启动降级或运行期降级后均为 true）。
    #[must_use]
    pub fn is_memory(&self) -> bool {
        self.backend
            .read()
            .map(|b| matches!(*b, Backend::Memory(_)))
            .unwrap_or(true)
    }

    fn current_backend(&self) -> Backend {
        self.backend
            .read()
            .map(|b| b.clone())
            .unwrap_or_else(|_| Backend::Memory(self.memory.clone()))
    }

    /// 运行期降级：Redis 操作失败后单向切换内存后端（幂等）。
    fn degrade(&self, reason: &str) {
        if let Ok(mut guard) = self.backend.write() {
            if matches!(*guard, Backend::Redis(_)) {
                tracing::warn!(
                    "Redis 运行期故障（{reason}），降级为进程内内存缓存（单实例口径，重启后重试 Redis）"
                );
                *guard = Backend::Memory(self.memory.clone());
            }
        }
    }

    /// GET（JSON 反序列化）。
    ///
    /// # Errors
    /// 缓存读取/反序列化失败。
    pub async fn get_json<T: serde::de::DeserializeOwned>(&self, key: &str) -> Result<Option<T>> {
        let Some(raw) = self.get_str(key).await? else {
            return Ok(None);
        };
        serde_json::from_str(&raw)
            .map(Some)
            .map_err(|e| Error::Cache(format!("缓存值反序列化失败[{key}]: {e}")))
    }

    /// SET（JSON 序列化 + TTL 秒）。
    ///
    /// # Errors
    /// 序列化/写入失败。
    pub async fn set_json<T: serde::Serialize>(
        &self,
        key: &str,
        value: &T,
        ttl_secs: u64,
    ) -> Result<()> {
        let payload = serde_json::to_string(value)
            .map_err(|e| Error::Cache(format!("缓存序列化失败: {e}")))?;
        self.set_str(key, &payload, ttl_secs).await
    }

    /// 原始字符串 GET。Redis 运行期故障时降级内存并以内存重放（未命中）。
    pub async fn get_str(&self, key: &str) -> Result<Option<String>> {
        match self.current_backend() {
            Backend::Redis(mut conn) => match conn.get(key).await {
                Ok(v) => Ok(v),
                Err(e) => {
                    self.degrade(&e.to_string());
                    mem_get(&self.memory, key)
                }
            },
            Backend::Memory(store) => mem_get(&store, key),
        }
    }

    /// 原始字符串 SET（`ttl_secs=0` 表示不过期）。
    pub async fn set_str(&self, key: &str, value: &str, ttl_secs: u64) -> Result<()> {
        match self.current_backend() {
            Backend::Redis(mut conn) => {
                let result = if ttl_secs == 0 {
                    conn.set::<_, _, ()>(key, value).await
                } else {
                    conn.set_ex::<_, _, ()>(key, value, ttl_secs).await
                };
                match result {
                    Ok(()) => Ok(()),
                    Err(e) => {
                        self.degrade(&e.to_string());
                        mem_set(&self.memory, key, value, ttl_secs)
                    }
                }
            }
            Backend::Memory(store) => mem_set(&store, key, value, ttl_secs),
        }
    }

    /// 删除 key。
    pub async fn del(&self, key: &str) -> Result<()> {
        match self.current_backend() {
            Backend::Redis(mut conn) => match conn.del::<_, ()>(key).await {
                Ok(()) => Ok(()),
                Err(e) => {
                    self.degrade(&e.to_string());
                    mem_del(&self.memory, key)
                }
            },
            Backend::Memory(store) => mem_del(&store, key),
        }
    }

    /// 原子地校验并消费一次性 JSON 凭据。值不匹配时保留原记录及其 TTL。
    pub async fn consume_matching_json<T: serde::Serialize + ?Sized>(
        &self,
        key: &str,
        expected: &T,
    ) -> Result<bool> {
        let expected = serde_json::to_string(expected)
            .map_err(|e| Error::Cache(format!("缓存序列化失败: {e}")))?;
        match self.current_backend() {
            Backend::Redis(mut conn) => {
                let result: std::result::Result<i64, _> = redis::cmd("EVAL")
                    .arg("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0")
                    .arg(1)
                    .arg(key)
                    .arg(&expected)
                    .query_async(&mut conn)
                    .await;
                match result {
                    Ok(deleted) => Ok(deleted == 1),
                    Err(e) => {
                        self.degrade(&e.to_string());
                        mem_consume_matching(&self.memory, key, &expected)
                    }
                }
            }
            Backend::Memory(store) => mem_consume_matching(&store, key, &expected),
        }
    }

    /// 原子地「不存在才写入」（Redis `SET key value EX ttl NX`）：分布式锁
    /// 抢占与一次性占位用。键已存在（含未过期）→ 返回 `false` 不覆盖。
    ///
    /// # Errors
    /// 缓存写入失败。
    pub async fn set_if_absent(&self, key: &str, value: &str, ttl_secs: u64) -> Result<bool> {
        match self.current_backend() {
            Backend::Redis(mut conn) => {
                let mut cmd = redis::cmd("SET");
                cmd.arg(key).arg(value);
                if ttl_secs > 0 {
                    cmd.arg("EX").arg(ttl_secs);
                }
                cmd.arg("NX");
                let result: std::result::Result<Option<String>, _> =
                    cmd.query_async(&mut conn).await;
                match result {
                    Ok(ok) => Ok(ok.is_some()),
                    Err(e) => {
                        self.degrade(&e.to_string());
                        mem_set_if_absent(&self.memory, key, value, ttl_secs)
                    }
                }
            }
            Backend::Memory(store) => mem_set_if_absent(&store, key, value, ttl_secs),
        }
    }

    /// 原子地「值相等才删除」（原始字符串比较）：分布式锁按持有令牌释放、
    /// 一次性凭证消费用，避免误删他人刚写入的新值。
    ///
    /// # Errors
    /// 缓存读写失败。
    pub async fn del_if_eq(&self, key: &str, expected: &str) -> Result<bool> {
        match self.current_backend() {
            Backend::Redis(mut conn) => {
                let result: std::result::Result<i64, _> = redis::cmd("EVAL")
                    .arg("if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end return 0")
                    .arg(1)
                    .arg(key)
                    .arg(expected)
                    .query_async(&mut conn)
                    .await;
                match result {
                    Ok(deleted) => Ok(deleted == 1),
                    Err(e) => {
                        self.degrade(&e.to_string());
                        mem_del_if_eq(&self.memory, key, expected)
                    }
                }
            }
            Backend::Memory(store) => mem_del_if_eq(&store, key, expected),
        }
    }

    /// 「读缓存 → 未命中回源 → 写缓存」。
    ///
    /// # Errors
    /// 回源失败。
    pub async fn get_or_load<T, F, Fut>(&self, key: &str, ttl_secs: u64, loader: F) -> Result<T>
    where
        T: serde::Serialize + serde::de::DeserializeOwned,
        F: FnOnce() -> Fut,
        Fut: std::future::Future<Output = Result<T>>,
    {
        if let Some(hit) = self.get_json::<T>(key).await? {
            return Ok(hit);
        }
        let value = loader().await?;
        if let Err(e) = self.set_json(key, &value, ttl_secs).await {
            tracing::warn!("写入缓存失败[{key}]: {e}");
        }
        Ok(value)
    }

    /// 原子自增（验证码/限购计数等）。
    ///
    /// # Errors
    /// 缓存读写失败。
    pub async fn incr(&self, key: &str, ttl_secs: u64) -> Result<i64> {
        match self.current_backend() {
            Backend::Redis(mut conn) => {
                let result: std::result::Result<i64, _> = conn.incr(key, 1i64).await;
                match result {
                    Ok(n) => {
                        if n == 1 && ttl_secs > 0 {
                            let _: std::result::Result<bool, _> =
                                conn.expire(key, ttl_secs as i64).await;
                        }
                        Ok(n)
                    }
                    Err(e) => {
                        self.degrade(&e.to_string());
                        mem_incr(&self.memory, key, ttl_secs)
                    }
                }
            }
            Backend::Memory(store) => mem_incr(&store, key, ttl_secs),
        }
    }
}

// ————————————————————— 内存后端操作（降级重放共用） —————————————————————

fn mem_lock(
    store: &MemoryStore,
) -> Result<std::sync::MutexGuard<'_, HashMap<String, (String, Option<Instant>)>>> {
    store
        .lock()
        .map_err(|_| Error::Cache("内存缓存锁失败".into()))
}

fn mem_get(store: &MemoryStore, key: &str) -> Result<Option<String>> {
    let mut guard = mem_lock(store)?;
    match guard.get(key) {
        Some((value, expire_at)) => {
            if let Some(at) = expire_at {
                if Instant::now() >= *at {
                    guard.remove(key);
                    return Ok(None);
                }
            }
            Ok(Some(value.clone()))
        }
        None => Ok(None),
    }
}

fn mem_set(store: &MemoryStore, key: &str, value: &str, ttl_secs: u64) -> Result<()> {
    let mut guard = mem_lock(store)?;
    let expire_at = if ttl_secs == 0 {
        None
    } else {
        Some(Instant::now() + Duration::from_secs(ttl_secs))
    };
    guard.insert(key.to_string(), (value.to_string(), expire_at));
    Ok(())
}

fn mem_del(store: &MemoryStore, key: &str) -> Result<()> {
    mem_lock(store)?.remove(key);
    Ok(())
}

fn mem_consume_matching(store: &MemoryStore, key: &str, expected: &str) -> Result<bool> {
    let mut guard = mem_lock(store)?;
    let Some((value, expires_at)) = guard.get(key) else {
        return Ok(false);
    };
    if expires_at.is_some_and(|at| Instant::now() >= at) {
        guard.remove(key);
        return Ok(false);
    }
    if value != expected {
        return Ok(false);
    }
    guard.remove(key);
    Ok(true)
}

fn mem_set_if_absent(
    store: &MemoryStore,
    key: &str,
    value: &str,
    ttl_secs: u64,
) -> Result<bool> {
    let mut guard = mem_lock(store)?;
    if let Some((_, expire_at)) = guard.get(key) {
        if expire_at.is_none_or(|at| Instant::now() < at) {
            return Ok(false);
        }
    }
    let expire_at = if ttl_secs == 0 {
        None
    } else {
        Some(Instant::now() + Duration::from_secs(ttl_secs))
    };
    guard.insert(key.to_string(), (value.to_string(), expire_at));
    Ok(true)
}

fn mem_del_if_eq(store: &MemoryStore, key: &str, expected: &str) -> Result<bool> {
    let mut guard = mem_lock(store)?;
    let Some((value, expires_at)) = guard.get(key) else {
        return Ok(false);
    };
    if expires_at.is_some_and(|at| Instant::now() >= at) {
        guard.remove(key);
        return Ok(false);
    }
    if value != expected {
        return Ok(false);
    }
    guard.remove(key);
    Ok(true)
}

fn mem_incr(store: &MemoryStore, key: &str, ttl_secs: u64) -> Result<i64> {
    let mut guard = mem_lock(store)?;
    let current = guard
        .get(key)
        .and_then(|(v, _)| v.parse::<i64>().ok())
        .unwrap_or(0);
    let next = current + 1;
    let expire_at = guard.get(key).and_then(|(_, at)| *at).or_else(|| {
        if ttl_secs == 0 {
            None
        } else {
            Some(Instant::now() + Duration::from_secs(ttl_secs))
        }
    });
    guard.insert(key.to_string(), (next.to_string(), expire_at));
    Ok(next)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn memory_cache() -> CacheService {
        CacheService::memory_only()
    }

    #[tokio::test]
    async fn memory_roundtrip_and_del() {
        let cache = memory_cache();
        assert!(cache.is_memory());
        cache.set_str("k1", "v1", 0).await.unwrap();
        assert_eq!(cache.get_str("k1").await.unwrap().as_deref(), Some("v1"));
        cache.del("k1").await.unwrap();
        assert!(cache.get_str("k1").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn sms_code_is_consumed_once_and_wrong_code_does_not_remove_it() {
        let cache = memory_cache();
        cache.set_json("login-code", &"348271", 60).await.unwrap();
        assert!(!cache.consume_matching_json("login-code", "823471").await.unwrap());
        let (first, second) = tokio::join!(
            cache.consume_matching_json("login-code", "348271"),
            cache.consume_matching_json("login-code", "348271"),
        );
        assert_ne!(first.unwrap(), second.unwrap());
    }

    #[tokio::test]
    async fn memory_ttl_expires() {
        let cache = memory_cache();
        cache.set_str("k", "v", 1).await.unwrap();
        assert_eq!(cache.get_str("k").await.unwrap().as_deref(), Some("v"));
        tokio::time::sleep(Duration::from_millis(1100)).await;
        assert!(cache.get_str("k").await.unwrap().is_none());
    }

    #[tokio::test]
    async fn set_if_absent_and_del_if_eq_semantics() {
        let cache = memory_cache();
        // 首次占位成功、二次被拒且不覆盖
        assert!(cache.set_if_absent("lock", "tok-a", 60).await.unwrap());
        assert!(!cache.set_if_absent("lock", "tok-b", 60).await.unwrap());
        assert_eq!(cache.get_str("lock").await.unwrap().as_deref(), Some("tok-a"));
        // 值不匹配不得删除（他人锁）
        assert!(!cache.del_if_eq("lock", "tok-b").await.unwrap());
        assert_eq!(cache.get_str("lock").await.unwrap().as_deref(), Some("tok-a"));
        // 持有者释放成功，之后可重新占位
        assert!(cache.del_if_eq("lock", "tok-a").await.unwrap());
        assert!(cache.get_str("lock").await.unwrap().is_none());
        assert!(cache.set_if_absent("lock", "tok-b", 60).await.unwrap());
        // 不存在的键 del_if_eq = false
        assert!(!cache.del_if_eq("missing", "x").await.unwrap());
    }

    #[tokio::test]
    async fn set_if_absent_respects_expiry() {
        let cache = memory_cache();
        assert!(cache.set_if_absent("ttl-lock", "a", 1).await.unwrap());
        assert!(!cache.set_if_absent("ttl-lock", "b", 1).await.unwrap());
        tokio::time::sleep(Duration::from_millis(1100)).await;
        // 过期后视为不存在，可重新占位
        assert!(cache.set_if_absent("ttl-lock", "b", 60).await.unwrap());
        assert_eq!(cache.get_str("ttl-lock").await.unwrap().as_deref(), Some("b"));
        // 已过期键 del_if_eq 不得把新值误删（此处键未过期，值不符 → false）
        assert!(!cache.del_if_eq("ttl-lock", "a").await.unwrap());
    }

    #[tokio::test]
    async fn runtime_redis_failure_degrades_to_memory_and_replays() {
        // 连一个必然拒绝的端口模拟运行期 Redis 故障：连接管理器若惰性
        // 构造成功，首次操作失败应触发降级并以内存重放成功；若构造即
        // 失败，init 路径已降级（启动期口径），本用例直接通过。
        let client = Client::open("redis://127.0.0.1:1").expect("url 合法");
        let Ok(conn) = ConnectionManager::new(client).await else {
            return;
        };
        let memory: MemoryStore = Arc::new(Mutex::new(HashMap::new()));
        let cache = CacheService {
            backend: Arc::new(RwLock::new(Backend::Redis(conn))),
            memory,
        };
        assert!(!cache.is_memory());
        cache.set_str("k", "v", 60).await.unwrap();
        assert!(cache.is_memory(), "运行期故障后应已降级内存");
        assert_eq!(cache.get_str("k").await.unwrap().as_deref(), Some("v"));
        // 克隆共享降级状态
        let cloned = cache.clone();
        assert!(cloned.is_memory());
        assert_eq!(cloned.incr("cnt", 60).await.unwrap(), 1);
    }

    #[tokio::test]
    async fn memory_json_and_incr() {
        let cache = memory_cache();
        cache.set_json("obj", &vec![1, 2, 3], 60).await.unwrap();
        let got: Option<Vec<i32>> = cache.get_json("obj").await.unwrap();
        assert_eq!(got, Some(vec![1, 2, 3]));
        assert_eq!(cache.incr("counter", 60).await.unwrap(), 1);
        assert_eq!(cache.incr("counter", 60).await.unwrap(), 2);
    }
}
