import { lazy, startTransition, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Spin } from '@douyinfe/semi-ui';
import { apiGet, clearToken, enterDemo, getToken, isDemo, verifyAdminSession } from './api';
import { applyAppearance, normalizeLayout, primaryColors, saveAppearance, type AppearanceSettings } from './theme';
import { getGlobalSettingsSnapshot, saveGlobalSettingsCache } from './globalSettings';
import AdminLayout, { type PageKey } from './layout/AdminLayout';
import TwoFactorStepUpModal from './components/TwoFactorStepUpModal';
import { ensureDecorateIconfonts } from './decorateIconfont';
import {
  resolveMallUrl,
  setMallSettings as cacheMallSettings,
  type MallSettings,
} from './mall';
import { CountrySelectField, ShopRegionCascaderField } from './components/RegionSettingFields';
const loadLogin = () => import('./pages/Login');
const Login = lazy(loadLogin);
const loadDashboard = () => import('./pages/Dashboard');
const Dashboard = lazy(loadDashboard);
const loadProducts = () => import('./pages/Products');
const Products = lazy(loadProducts);
const loadOrders = () => import('./pages/Orders');
const Orders = lazy(loadOrders);
const loadMembers = () => import('./pages/Members');
const Members = lazy(loadMembers);
const loadContent = () => import('./pages/Content');
const Content = lazy(loadContent);
const loadBrands = () => import('./pages/Brands');
const Brands = lazy(loadBrands);
const loadProductGroups = () => import('./pages/ProductGroups');
const ProductGroups = lazy(loadProductGroups);
const loadCategories = () => import('./pages/Categories');
const Categories = lazy(loadCategories);
const loadProductServices = () => import('./pages/ProductServices');
const ProductServices = lazy(loadProductServices);
const loadComments = () => import('./pages/Comments');
const Comments = lazy(loadComments);
const loadAttributesTemplates = () => import('./pages/AttributesTemplates');
const AttributesTemplates = lazy(loadAttributesTemplates);
const loadFriendLinks = () => import('./pages/FriendLinks');
const FriendLinks = lazy(loadFriendLinks);
const loadRegions = () => import('./pages/Regions');
const Regions = lazy(loadRegions);
const loadLogisticsCompanies = () => import('./pages/LogisticsCompanies');
const LogisticsCompanies = lazy(loadLogisticsCompanies);
const loadAppVersion = () => import('./pages/AppVersion');
const AppVersion = lazy(loadAppVersion);
const loadSystemUpdate = () => import('./pages/SystemUpdate');
const SystemUpdate = lazy(loadSystemUpdate);
const loadClientRelease = () => import('./pages/ClientRelease');
const ClientRelease = lazy(loadClientRelease);
const loadStoreWorkbench = () => import('./pages/StoreWorkbench');
const StoreWorkbench = lazy(loadStoreWorkbench);
const loadAccountSecuritySettings = () => import('./pages/AccountSecuritySettings');
const AccountSecuritySettings = lazy(loadAccountSecuritySettings);
const loadAdminLogs = () => import('./pages/AdminLogs');
const AdminLogs = lazy(loadAdminLogs);
const loadAdminUsers = () => import('./pages/AdminUsers');
const AdminUsers = lazy(loadAdminUsers);
const loadRoles = () => import('./pages/Roles');
const Roles = lazy(loadRoles);
const loadAgreementPage = () => import('./pages/AgreementPage');
const AgreementPage = lazy(loadAgreementPage);
const loadAccountManage = () => import('./pages/AccountManage');
const AccountManage = lazy(loadAccountManage);
const loadTaxRates = () => import('./pages/TaxRates');
const TaxRates = lazy(loadTaxRates);
const loadShippingTypes = () => import('./pages/ShippingTypes');
const ShippingTypes = lazy(loadShippingTypes);
const loadShippingSettingsPage = () => import('./pages/ShippingSettings');
const ShippingSettingsPage = lazy(loadShippingSettingsPage);
import type { ConfigRendererContext, ConfigFieldGroup, ConfigFieldRule, ConfigNumberLimit } from './pages/AutoConfigPage';
const loadAutoConfigPage = () => import('./pages/AutoConfigPage');
const AutoConfigPage = lazy(loadAutoConfigPage);
const loadBusinessLicenseConfigField = () => import('./pages/AutoConfigPage').then((m) => ({ default: m.BusinessLicenseConfigField }));
const BusinessLicenseConfigField = lazy(loadBusinessLicenseConfigField);
const loadCopyrightConfigField = () => import('./pages/AutoConfigPage').then((m) => ({ default: m.CopyrightConfigField }));
const CopyrightConfigField = lazy(loadCopyrightConfigField);
const loadTechSupportConfigField = () => import('./pages/AutoConfigPage').then((m) => ({ default: m.TechSupportConfigField }));
const TechSupportConfigField = lazy(loadTechSupportConfigField);
import MultilingualInput from './components/MultilingualInput';
import AfterSalesReasonField from './config/AfterSalesReasonField';
const loadLogisticsSettings = () => import('./pages/LogisticsSettings');
const LogisticsSettings = lazy(loadLogisticsSettings);
const loadPayLogs = () => import('./pages/PayLogs');
const PayLogs = lazy(loadPayLogs);
const loadRefundLogs = () => import('./pages/RefundLogs');
const RefundLogs = lazy(loadRefundLogs);
const loadBalanceLogs = () => import('./pages/BalanceLogs');
const BalanceLogs = lazy(loadBalanceLogs);
const loadUserCashLogs = () => import('./pages/UserCashLogs');
const UserCashLogs = lazy(loadUserCashLogs);
const loadVendorSettlementStatements = () => import('./pages/VendorSettlementStatements');
const VendorSettlementStatements = lazy(loadVendorSettlementStatements);
const loadStaffWalletLogs = () => import('./pages/StaffWalletLogs');
const StaffWalletLogs = lazy(loadStaffWalletLogs);
const loadBuyerShow = () => import('./pages/BuyerShow');
const BuyerShow = lazy(loadBuyerShow);
const loadIntegralLogs = () => import('./pages/IntegralLogs');
const IntegralLogs = lazy(loadIntegralLogs);
const loadRefundApplyList = () => import('./pages/FinanceLists').then((m) => ({ default: m.RefundApplyList }));
const RefundApplyList = lazy(loadRefundApplyList);
const loadWithdrawApplyList = () => import('./pages/FinanceLists').then((m) => ({ default: m.WithdrawApplyList }));
const WithdrawApplyList = lazy(loadWithdrawApplyList);
const loadRechargeOrderList = () => import('./pages/FinanceLists').then((m) => ({ default: m.RechargeOrderList }));
const RechargeOrderList = lazy(loadRechargeOrderList);
const loadUserInvoiceList = () => import('./pages/FinanceLists').then((m) => ({ default: m.UserInvoiceList }));
const UserInvoiceList = lazy(loadUserInvoiceList);
const loadOrderInvoiceList = () => import('./pages/FinanceLists').then((m) => ({ default: m.OrderInvoiceList }));
const OrderInvoiceList = lazy(loadOrderInvoiceList);
const loadInvoiceCorrectionList = () => import('./pages/InvoiceSeats').then((m) => ({ default: m.InvoiceCorrectionList }));
const InvoiceCorrectionList = lazy(loadInvoiceCorrectionList);
const loadInvoiceSubjectList = () => import('./pages/InvoiceSeats').then((m) => ({ default: m.InvoiceSubjectList }));
const InvoiceSubjectList = lazy(loadInvoiceSubjectList);
const loadMailTemplateList = () => import('./pages/MiscSeats').then((m) => ({ default: m.MailTemplateList }));
const MailTemplateList = lazy(loadMailTemplateList);
const loadPrintLogList = () => import('./pages/MiscSeats').then((m) => ({ default: m.PrintLogList }));
const PrintLogList = lazy(loadPrintLogList);
const loadPushLogList = () => import('./pages/MiscSeats').then((m) => ({ default: m.PushLogList }));
const PushLogList = lazy(loadPushLogList);
const loadDepositRules = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.DepositRules }));
const DepositRules = lazy(loadDepositRules);
const loadDepositAccounts = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.DepositAccounts }));
const DepositAccounts = lazy(loadDepositAccounts);
const loadDepositQuery = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.DepositQuery }));
const DepositQuery = lazy(loadDepositQuery);
const loadDepositAudit = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.DepositAudit }));
const DepositAudit = lazy(loadDepositAudit);
const loadDepositLogs = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.DepositLogs }));
const DepositLogs = lazy(loadDepositLogs);
const loadCategoryFeeRules = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.CategoryFeeRules }));
const CategoryFeeRules = lazy(loadCategoryFeeRules);
const loadMerchantApplications = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.MerchantApplications }));
const MerchantApplications = lazy(loadMerchantApplications);
const loadSubMerchants = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.SubMerchants }));
const SubMerchants = lazy(loadSubMerchants);
const loadProfitSharing = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.ProfitSharing }));
const ProfitSharing = lazy(loadProfitSharing);
const loadStatementDownload = () => import('./pages/FinanceMoreLists').then((m) => ({ default: m.StatementDownload }));
const StatementDownload = lazy(loadStatementDownload);
const loadPosWorkbench = () => import('./pages/PosWorkbench');
const PosWorkbench = lazy(loadPosWorkbench);
const loadCashierDevices = () => import('./pages/PosPages').then((m) => ({ default: m.CashierDevices }));
const CashierDevices = lazy(loadCashierDevices);
const loadPosCashierList = () => import('./pages/PosCashierList');
const PosCashierList = lazy(loadPosCashierList);
const loadReceiptPrintersPage = () => import('./pages/ReceiptPrinters');
const ReceiptPrintersPage = lazy(loadReceiptPrintersPage);
const loadPaymentSettings = () => import('./pages/PaymentSettings');
const PaymentSettings = lazy(loadPaymentSettings);
const loadNoticeSettings = () => import('./pages/NoticeSettings');
const NoticeSettings = lazy(loadNoticeSettings);
const loadWithdrawalSettings = () => import('./pages/WithdrawalSettings');
const WithdrawalSettings = lazy(loadWithdrawalSettings);
const loadProfitSharingSettings = () => import('./pages/ProfitSharingSettings');
const ProfitSharingSettings = lazy(loadProfitSharingSettings);
const loadDepositSettings = () => import('./pages/DepositSettings');
const DepositSettings = lazy(loadDepositSettings);
const loadPriceDisplaySettings = () => import('./pages/PriceDisplaySettings');
const PriceDisplaySettings = lazy(loadPriceDisplaySettings);
const loadPaidCancelRefundSettings = () => import('./pages/PaidCancelRefundSettings');
const PaidCancelRefundSettings = lazy(loadPaidCancelRefundSettings);
const loadGiftOrderSettings = () => import('./pages/GiftOrderSettings');
const GiftOrderSettings = lazy(loadGiftOrderSettings);
const loadKitchenBoard = () => import('./pages/KitchenBoard');
const KitchenBoard = lazy(loadKitchenBoard);
const loadAdCampaignManage = () => import('./pages/AdCampaignManage');
const AdCampaignManage = lazy(loadAdCampaignManage);
const loadAdSettingsPage = () => import('./pages/AdSettings');
const AdSettingsPage = lazy(loadAdSettingsPage);
const loadAdPromotionManage = () => import('./pages/selfService/AdPromotion');
const AdPromotionManage = lazy(loadAdPromotionManage);
const loadBuyStyleSettings = () => import('./pages/BuyStyleSettings');
const BuyStyleSettings = lazy(loadBuyStyleSettings);
const loadSystemModeSettings = () => import('./pages/SystemModeSettings');
const SystemModeSettings = lazy(loadSystemModeSettings);
const loadPlatformModeSettings = () => import('./pages/PlatformModeSettings');
const PlatformModeSettings = lazy(loadPlatformModeSettings);
const loadFederationSettings = () => import('./pages/FederationSettings');
const FederationSettings = lazy(loadFederationSettings);
const loadSiteClone = () => import('./pages/SiteClone');
const SiteClone = lazy(loadSiteClone);
const loadTakeoutManage = () => import('./pages/TakeoutManage');
const TakeoutManage = lazy(loadTakeoutManage);
const loadStoreMapDistribution = () => import('./pages/StoreMapDistribution');
const StoreMapDistribution = lazy(loadStoreMapDistribution);
const loadPlatformAnnouncements = () => import('./pages/PlatformAnnouncements');
const PlatformAnnouncements = lazy(loadPlatformAnnouncements);
const loadOrgOverview = () => import('./pages/OrgOverview');
const OrgOverview = lazy(loadOrgOverview);
const loadHubLinks = () => import('./pages/HubLinks');
const HubLinks = lazy(loadHubLinks);
const loadHubPairing = () => import('./pages/HubPairing');
const HubPairing = lazy(loadHubPairing);
const loadMyLinks = () => import('./pages/MyLinks');
const MyLinks = lazy(loadMyLinks);
const loadHubCredentials = () => import('./pages/HubCredentials');
const HubCredentials = lazy(loadHubCredentials);
const loadHubAggregation = () => import('./pages/HubAggregation');
const HubAggregation = lazy(loadHubAggregation);
const loadHubMembers = () => import('./pages/HubMembers');
const HubMembers = lazy(loadHubMembers);
const loadHubOrders = () => import('./pages/HubOrders');
const HubOrders = lazy(loadHubOrders);
const loadHubSso = () => import('./pages/HubSso');
const HubSso = lazy(loadHubSso);
const loadHubConfig = () => import('./pages/HubConfig');
const HubConfig = lazy(loadHubConfig);
const loadHubXOrders = () => import('./pages/HubXOrders');
const HubXOrders = lazy(loadHubXOrders);
const loadHubWallet = () => import('./pages/HubWallet');
const HubWallet = lazy(loadHubWallet);
const loadHubSettlement = () => import('./pages/HubSettlement');
const HubSettlement = lazy(loadHubSettlement);
const loadFeedKeys = () => import('./pages/FeedKeys');
const FeedKeys = lazy(loadFeedKeys);
const loadUpstreamSources = () => import('./pages/UpstreamSources');
const UpstreamSources = lazy(loadUpstreamSources);
const loadFulfillmentTemplates = () => import('./pages/FulfillmentTemplates');
const FulfillmentTemplates = lazy(loadFulfillmentTemplates);
const loadFontSettings = () => import('./pages/FontSettings');
const FontSettings = lazy(loadFontSettings);
import { applyAdminFont, type FontSettingsConfig } from './fontRegistry';
const loadKefuSettings = () => import('./pages/KefuSettings');
const KefuSettings = lazy(loadKefuSettings);
const loadShopSettings = () => import('./pages/ShopSettings');
const ShopSettings = lazy(loadShopSettings);
const loadStoreSettings = () => import('./pages/StoreSettings');
const StoreSettings = lazy(loadStoreSettings);
const loadStoreTips = () => import('./pages/StoreTips');
const StoreTips = lazy(loadStoreTips);
const loadStoreAreas = () => import('./pages/StoreAreas');
const StoreAreas = lazy(loadStoreAreas);
const loadStoreList = () => import('./pages/StoreList');
const StoreList = lazy(loadStoreList);
const loadSelfPackList = () => import('./pages/SelfPackList');
const SelfPackList = lazy(loadSelfPackList);
const loadDeliverymanList = () => import('./pages/StaffPages').then((m) => ({ default: m.DeliverymanList }));
const DeliverymanList = lazy(loadDeliverymanList);
const loadServicemanList = () => import('./pages/StaffPages').then((m) => ({ default: m.ServicemanList }));
const ServicemanList = lazy(loadServicemanList);
const loadStaffApplyManage = () => import('./pages/RiderManagePages').then((m) => ({ default: m.StaffApplyManage }));
const StaffApplyManage = lazy(loadStaffApplyManage);
const loadDeliveryOrderManage = () => import('./pages/RiderManagePages').then((m) => ({ default: m.DeliveryOrderManage }));
const DeliveryOrderManage = lazy(loadDeliveryOrderManage);
const loadRiderTrackManage = () => import('./pages/RiderManagePages').then((m) => ({ default: m.RiderTrackManage }));
const RiderTrackManage = lazy(loadRiderTrackManage);
const loadDeliveryStaffWithdraw = () => import('./pages/StaffWithdrawPages').then((m) => ({ default: m.DeliveryStaffWithdraw }));
const DeliveryStaffWithdraw = lazy(loadDeliveryStaffWithdraw);
const loadServerStaffWithdraw = () => import('./pages/StaffWithdrawPages').then((m) => ({ default: m.ServerStaffWithdraw }));
const ServerStaffWithdraw = lazy(loadServerStaffWithdraw);
const loadWholesalers = () => import('./pages/Wholesalers').then((m) => ({ default: m.Wholesalers }));
const Wholesalers = lazy(loadWholesalers);
const loadWholesalerGrades = () => import('./pages/WholesalerGrades').then((m) => ({ default: m.WholesalerGrades }));
const WholesalerGrades = lazy(loadWholesalerGrades);
const loadWholesaleSetting = () => import('./pages/WholesaleSetting').then((m) => ({ default: m.WholesaleSetting }));
const WholesaleSetting = lazy(loadWholesaleSetting);
const loadWholesaleProducts = () => import('./pages/WholesaleProducts').then((m) => ({ default: m.WholesaleProducts }));
const WholesaleProducts = lazy(loadWholesaleProducts);
const loadWholesaleSummary = () => import('./pages/WholesaleSummary').then((m) => ({ default: m.WholesaleSummary }));
const WholesaleSummary = lazy(loadWholesaleSummary);
const loadStorePickupSetting = () => import('./pages/StorePickupSetting').then((m) => ({ default: m.StorePickupSetting }));
const StorePickupSetting = lazy(loadStorePickupSetting);
const loadStoreAppointmentTemplates = () => import('./pages/StoreAppointmentTemplates').then((m) => ({ default: m.StoreAppointmentTemplates }));
const StoreAppointmentTemplates = lazy(loadStoreAppointmentTemplates);
const loadStoreEntryRuleSetting = () => import('./pages/StoreEntryRuleSetting').then((m) => ({ default: m.StoreEntryRuleSetting }));
const StoreEntryRuleSetting = lazy(loadStoreEntryRuleSetting);
const loadWechatLiveMiniAppSetting = () => import('./pages/WechatLiveMiniAppSetting').then((m) => ({ default: m.WechatLiveMiniAppSetting }));
const WechatLiveMiniAppSetting = lazy(loadWechatLiveMiniAppSetting);
const loadShippingTemplates = () => import('./pages/ShippingTemplates').then((m) => ({ default: m.ShippingTemplates }));
const ShippingTemplates = lazy(loadShippingTemplates);
const loadMessageTypes = () => import('./pages/MessageTypes').then((m) => ({ default: m.MessageTypes }));
const MessageTypes = lazy(loadMessageTypes);
const loadSalesmanOverview = () => import('./pages/SalesmanOverview');
const SalesmanOverview = lazy(loadSalesmanOverview);
const loadSalesmanAnalysisTable = () => import('./pages/SalesmanOverview').then((m) => ({ default: m.SalesmanAnalysisTable }));
const SalesmanAnalysisTable = lazy(loadSalesmanAnalysisTable);
const loadSalesmanRankingTable = () => import('./pages/SalesmanOverview').then((m) => ({ default: m.SalesmanRankingTable }));
const SalesmanRankingTable = lazy(loadSalesmanRankingTable);
const loadSalesmanSubgroup = () => import('./pages/SalesmanSubgroup');
const SalesmanSubgroup = lazy(loadSalesmanSubgroup);
const loadSalesmanNotice = () => import('./pages/SalesmanContent').then((m) => ({ default: m.SalesmanNotice }));
const SalesmanNotice = lazy(loadSalesmanNotice);
const loadSalesmanMaterialCategory = () => import('./pages/SalesmanContent').then((m) => ({ default: m.SalesmanMaterialCategory }));
const SalesmanMaterialCategory = lazy(loadSalesmanMaterialCategory);
const loadSalesmanMaterial = () => import('./pages/SalesmanContent').then((m) => ({ default: m.SalesmanMaterial }));
const SalesmanMaterial = lazy(loadSalesmanMaterial);
const loadSalesmanDetailed = () => import('./pages/SalesmanDetailedPages').then((m) => ({ default: m.SalesmanDetailed }));
const SalesmanDetailed = lazy(loadSalesmanDetailed);
const loadCustomerTransactions = () => import('./pages/SalesmanDetailedPages').then((m) => ({ default: m.CustomerTransactions }));
const CustomerTransactions = lazy(loadCustomerTransactions);
const loadSalesmanSettlementSetting = () => import('./pages/SalesmanSettlementPages').then((m) => ({ default: m.SalesmanSettlementSetting }));
const SalesmanSettlementSetting = lazy(loadSalesmanSettlementSetting);
const loadSalesmanPerformanceSettlement = () => import('./pages/SalesmanSettlementPages').then((m) => ({ default: m.SalesmanPerformanceSettlement }));
const SalesmanPerformanceSettlement = lazy(loadSalesmanPerformanceSettlement);
const loadSalesmanPromoteMode = () => import('./pages/SalesmanPromoteAndProducts').then((m) => ({ default: m.SalesmanPromoteMode }));
const SalesmanPromoteMode = lazy(loadSalesmanPromoteMode);
const loadSalesmanProducts = () => import('./pages/SalesmanPromoteAndProducts').then((m) => ({ default: m.SalesmanProducts }));
const SalesmanProducts = lazy(loadSalesmanProducts);
const loadSalesmanPromoters = () => import('./pages/SalesmanPromoteAndProducts').then((m) => ({ default: m.SalesmanPromoters }));
const SalesmanPromoters = lazy(loadSalesmanPromoters);
const loadLanguagesList = () => import('./pages/MultiLanguagePages').then((m) => ({ default: m.LanguagesList }));
const LanguagesList = lazy(loadLanguagesList);
const loadCurrencyManagement = () => import('./pages/MultiLanguagePages').then((m) => ({ default: m.CurrencyManagement }));
const CurrencyManagement = lazy(loadCurrencyManagement);
const loadTranslationContent = () => import('./pages/MultiLanguagePages').then((m) => ({ default: m.TranslationContent }));
const TranslationContent = lazy(loadTranslationContent);
const loadVerbalAssociation = () => import('./pages/MultiLanguagePages').then((m) => ({ default: m.VerbalAssociation }));
const VerbalAssociation = lazy(loadVerbalAssociation);
const loadAreaCode = () => import('./pages/MultiLanguagePages').then((m) => ({ default: m.AreaCode }));
const AreaCode = lazy(loadAreaCode);
const loadAiImageSetting = () => import('./pages/MultiLanguagePages').then((m) => ({ default: m.AiImageSetting }));
const AiImageSetting = lazy(loadAiImageSetting);
const loadIntraCityDelivery = () => import('./pages/O2ODeliveryServicePages').then((m) => ({ default: m.IntraCityDelivery }));
const IntraCityDelivery = lazy(loadIntraCityDelivery);
const loadHomeService = () => import('./pages/O2ODeliveryServicePages').then((m) => ({ default: m.HomeService }));
const HomeService = lazy(loadHomeService);
const loadPremiumMembers = () => import('./pages/PremiumMemberPages').then((m) => ({ default: m.PremiumMembers }));
const PremiumMembers = lazy(loadPremiumMembers);
const loadPremiumMemberRights = () => import('./pages/PremiumMemberPages').then((m) => ({ default: m.PremiumMemberRights }));
const PremiumMemberRights = lazy(loadPremiumMemberRights);
const loadSupplierList = () => import('./pages/SupplyChainSupplierPages').then((m) => ({ default: m.SupplierList }));
const SupplierList = lazy(loadSupplierList);
const loadSupplierCategories = () => import('./pages/SupplyChainSupplierPages').then((m) => ({ default: m.SupplierCategories }));
const SupplierCategories = lazy(loadSupplierCategories);
const loadSupplierProducts = () => import('./pages/SupplyChainSupplierPages').then((m) => ({ default: m.SupplierProducts }));
const SupplierProducts = lazy(loadSupplierProducts);
const loadPurchaseSetting = () => import('./pages/SupplyChainSupplierPages').then((m) => ({ default: m.PurchaseSetting }));
const PurchaseSetting = lazy(loadPurchaseSetting);
const loadPurchaseOrders = () => import('./pages/SupplyChainPurchasePages').then((m) => ({ default: m.PurchaseOrders }));
const PurchaseOrders = lazy(loadPurchaseOrders);
const loadPurchaseInbound = () => import('./pages/SupplyChainPurchasePages').then((m) => ({ default: m.PurchaseInbound }));
const PurchaseInbound = lazy(loadPurchaseInbound);
const loadPurchaseReturns = () => import('./pages/SupplyChainPurchasePages').then((m) => ({ default: m.PurchaseReturns }));
const PurchaseReturns = lazy(loadPurchaseReturns);
const loadPurchaseReconciliation = () => import('./pages/SupplyChainPurchasePages').then((m) => ({ default: m.PurchaseReconciliation }));
const PurchaseReconciliation = lazy(loadPurchaseReconciliation);
const loadShopTipManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.ShopTipManage }));
const ShopTipManage = lazy(loadShopTipManage);
const loadShopGroupManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.ShopGroupManage }));
const ShopGroupManage = lazy(loadShopGroupManage);
const loadOfflinePaymentClaimManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.OfflinePaymentClaimManage }));
const OfflinePaymentClaimManage = lazy(loadOfflinePaymentClaimManage);
const loadImageSearchManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.ImageSearchManage }));
const ImageSearchManage = lazy(loadImageSearchManage);
const loadVendorAccountManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.VendorAccountManage }));
const VendorAccountManage = lazy(loadVendorAccountManage);
const loadVendorFundsManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.VendorFundsManage }));
const VendorFundsManage = lazy(loadVendorFundsManage);
const loadVendorFinancialLogManage = () => import('./pages/OverseasExtraPages').then((m) => ({ default: m.VendorFinancialLogManage }));
const VendorFinancialLogManage = lazy(loadVendorFinancialLogManage);
const loadShopAccountOverview = () => import('./pages/ShopFundsPages').then((m) => ({ default: m.ShopAccountOverview }));
const ShopAccountOverview = lazy(loadShopAccountOverview);
const loadShopFundsManage = () => import('./pages/ShopFundsPages').then((m) => ({ default: m.ShopFundsManage }));
const ShopFundsManage = lazy(loadShopFundsManage);
const loadShopFinancialLogManage = () => import('./pages/ShopFundsPages').then((m) => ({ default: m.ShopFinancialLogManage }));
const ShopFinancialLogManage = lazy(loadShopFinancialLogManage);
const loadLicensedPage = () => import('./pages/LicensedPage');
const LicensedPage = lazy(loadLicensedPage);
const loadKefuWorkbench = () => import('./pages/KefuWorkbench').then((m) => ({ default: m.KefuWorkbench }));
const KefuWorkbench = lazy(loadKefuWorkbench);
const loadKefuWorkbenchStandalone = () => import('./pages/KefuWorkbench').then((m) => ({ default: m.KefuWorkbenchStandalone }));
const KefuWorkbenchStandalone = lazy(loadKefuWorkbenchStandalone);
const loadKefuH5Workbench = () => import('./pages/KefuH5').then((m) => ({ default: m.KefuH5Workbench }));
const KefuH5Workbench = lazy(loadKefuH5Workbench);
const loadKefuHistory = () => import('./pages/KefuWorkbench').then((m) => ({ default: m.KefuHistory }));
const KefuHistory = lazy(loadKefuHistory);
const loadShopInfoDashboard = () => import('./pages/MerchantVendorExtras').then((m) => ({ default: m.ShopInfoDashboard }));
const ShopInfoDashboard = lazy(loadShopInfoDashboard);
const loadShopStaffManage = () => import('./pages/MerchantVendorExtras').then((m) => ({ default: m.ShopStaffManage }));
const ShopStaffManage = lazy(loadShopStaffManage);
const loadShopTeamSettings = () => import('./pages/MerchantVendorExtras').then((m) => ({ default: m.ShopTeamSettings }));
const ShopTeamSettings = lazy(loadShopTeamSettings);
const loadVendorBindShopManage = () => import('./pages/MerchantVendorExtras').then((m) => ({ default: m.VendorBindShopManage }));
const VendorBindShopManage = lazy(loadVendorBindShopManage);
const loadVendorStaffManage = () => import('./pages/MerchantVendorExtras').then((m) => ({ default: m.VendorStaffManage }));
const VendorStaffManage = lazy(loadVendorStaffManage);
const loadPcDecorateEditor = () => import('./pages/PcDecorateEditor');
const PcDecorateEditor = lazy(loadPcDecorateEditor);
const loadAiMcpSettings = () => import('./pages/AiMcpSettings');
const AiMcpSettings = lazy(loadAiMcpSettings);
const loadAiAssistant = () => import('./pages/AiAssistant');
const AiAssistant = lazy(loadAiAssistant);
const loadAiChannels = () => import('./pages/AiChannels');
const AiChannels = lazy(loadAiChannels);
const loadAiUsage = () => import('./pages/AiUsage');
const AiUsage = lazy(loadAiUsage);
const loadAiGuideSettings = () => import('./pages/AiGuideSettings');
const AiGuideSettings = lazy(loadAiGuideSettings);
const loadOpsCodeSettings = () => import('./pages/OpsCodeSettings');
const OpsCodeSettings = lazy(loadOpsCodeSettings);
const loadSeoCheckPage = () => import('./pages/SeoCheckPage');
const loadSeoTemplateEditor = () => import('./pages/SeoTemplateEditor');
const SeoCheckPage = lazy(loadSeoCheckPage);
const SeoTemplateEditor = lazy(loadSeoTemplateEditor);
const loadDelayedTasks = () => import('./pages/DelayedTasks');
const DelayedTasks = lazy(loadDelayedTasks);
const loadProductAuditQueue = () => import('./pages/ProductAuditQueue');
const ProductAuditQueue = lazy(loadProductAuditQueue);
const loadLogisticsApiLogs = () => import('./pages/LogisticsApiLogs');
const LogisticsApiLogs = lazy(loadLogisticsApiLogs);
const loadAiMcpApprovals = () => import('./pages/AiMcpApprovals');
const AiMcpApprovals = lazy(loadAiMcpApprovals);
const loadAiMcpLogs = () => import('./pages/AiMcpLogs');
const AiMcpLogs = lazy(loadAiMcpLogs);
const loadShopDashboardManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopDashboardManage }));
const ShopDashboardManage = lazy(loadShopDashboardManage);
const loadShopBalanceManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopBalanceManage }));
const ShopBalanceManage = lazy(loadShopBalanceManage);
const loadShopAccountListManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopAccountListManage }));
const ShopAccountListManage = lazy(loadShopAccountListManage);
const loadShopWithdrawManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopWithdrawManage }));
const ShopWithdrawManage = lazy(loadShopWithdrawManage);
const loadShopDepositManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopDepositManage }));
const ShopDepositManage = lazy(loadShopDepositManage);
const loadShopFinancialLogSelfManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopFinancialLogSelfManage }));
const ShopFinancialLogSelfManage = lazy(loadShopFinancialLogSelfManage);
const loadShopProductCategoryManage = () => import('./pages/selfService').then((m) => ({ default: m.ShopProductCategoryManage }));
const ShopProductCategoryManage = lazy(loadShopProductCategoryManage);
const loadVendorDashboardManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorDashboardManage }));
const VendorDashboardManage = lazy(loadVendorDashboardManage);
const loadVendorBalanceManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorBalanceManage }));
const VendorBalanceManage = lazy(loadVendorBalanceManage);
const loadVendorAccountListManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorAccountListManage }));
const VendorAccountListManage = lazy(loadVendorAccountListManage);
const loadVendorWithdrawManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorWithdrawManage }));
const VendorWithdrawManage = lazy(loadVendorWithdrawManage);
const loadVendorDepositManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorDepositManage }));
const VendorDepositManage = lazy(loadVendorDepositManage);
const loadVendorInfoManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorInfoManage }));
const VendorInfoManage = lazy(loadVendorInfoManage);
const loadVendorProductStockManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorProductStockManage }));
const VendorProductStockManage = lazy(loadVendorProductStockManage);
const loadVendorStockLogManage = () => import('./pages/selfService').then((m) => ({ default: m.VendorStockLogManage }));
const VendorStockLogManage = lazy(loadVendorStockLogManage);
// 简版移动装修编辑器已彻底移除（原 ./pages/MobileDecorateEditor 文件已删除，2026-11-15）；
// ?page=mobileDecorateEditor 由下方 MobileDecorateEditorRedirect 跳转到新版 H5 装修编辑器。
const loadH5DecorateEditor = () => import('./pages/decorateEditorH5');
const H5DecorateEditor = lazy(loadH5DecorateEditor);
const loadAccountPanel = () => import('./pages/FinanceOverviewPages').then((m) => ({ default: m.AccountPanel }));
const AccountPanel = lazy(loadAccountPanel);
const loadDistributionCommission = () => import('./pages/FinanceOverviewPages').then((m) => ({ default: m.DistributionCommission }));
const DistributionCommission = lazy(loadDistributionCommission);
const loadShopWithdrawApplySummary = () => import('./pages/FinanceOverviewPages').then((m) => ({ default: m.ShopWithdrawApplySummary }));
const ShopWithdrawApplySummary = lazy(loadShopWithdrawApplySummary);
const loadStaffFundWallet = () => import('./pages/FinanceOverviewPages').then((m) => ({ default: m.StaffFundWallet }));
const StaffFundWallet = lazy(loadStaffFundWallet);
const loadWechatMenu = () => import('./pages/WechatMenu');
const WechatMenu = lazy(loadWechatMenu);
const loadWechatKeywordReply = () => import('./pages/WechatVoicePages').then((m) => ({ default: m.WechatKeywordReply }));
const WechatKeywordReply = lazy(loadWechatKeywordReply);
const loadWechatAutoReply = () => import('./pages/WechatVoicePages').then((m) => ({ default: m.WechatAutoReply }));
const WechatAutoReply = lazy(loadWechatAutoReply);
const loadVoiceBroadcast = () => import('./pages/WechatVoicePages').then((m) => ({ default: m.VoiceBroadcast }));
const VoiceBroadcast = lazy(loadVoiceBroadcast);
const loadPromotionOverview = () => import('./pages/PromotionExtraPages').then((m) => ({ default: m.PromotionOverview }));
const PromotionOverview = lazy(loadPromotionOverview);
const loadPromotionStyle = () => import('./pages/PromotionExtraPages').then((m) => ({ default: m.PromotionStyle }));
const PromotionStyle = lazy(loadPromotionStyle);
const loadRewardGift = () => import('./pages/PromotionExtraPages').then((m) => ({ default: m.RewardGift }));
const RewardGift = lazy(loadRewardGift);
const loadSignInSetting = () => import('./pages/PromotionExtraPages').then((m) => ({ default: m.SignInSetting }));
const SignInSetting = lazy(loadSignInSetting);
const loadECard = () => import('./pages/PromotionExtraPages').then((m) => ({ default: m.ECard }));
const ECard = lazy(loadECard);
const loadLottery = () => import('./pages/Lottery');
const Lottery = lazy(loadLottery);
const loadGiftCards = () => import('./pages/GiftCards');
const GiftCards = lazy(loadGiftCards);
const loadPrintDesigner = () => import('./pages/PrintDesigner');
const PrintDesigner = lazy(loadPrintDesigner);
const loadThemeStyle = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.ThemeStyle }));
const ThemeStyle = lazy(loadThemeStyle);
const loadMobileDecoratePages = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileDecoratePages }));
const MobileDecoratePages = lazy(loadMobileDecoratePages);
const loadMobileSplashAd = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileSplashAd }));
const MobileSplashAd = lazy(loadMobileSplashAd);
const loadMobileNav = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileNav }));
const MobileNav = lazy(loadMobileNav);
const loadClassifyDecorate = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.ClassifyDecorate }));
const ClassifyDecorate = lazy(loadClassifyDecorate);
const loadMobileUserDecorate = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileUserDecorate }));
const MobileUserDecorate = lazy(loadMobileUserDecorate);
const loadMobileUserOverseas = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileUserOverseas }));
const MobileUserOverseas = lazy(loadMobileUserOverseas);
const loadMobileSearchStyle = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileSearchStyle }));
const MobileSearchStyle = lazy(loadMobileSearchStyle);
const loadMobileCatNav = () => import('./pages/DecorateMobilePages').then((m) => ({ default: m.MobileCatNav }));
const MobileCatNav = lazy(loadMobileCatNav);
const loadPcDecorateHome = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcDecorateHome }));
const PcDecorateHome = lazy(loadPcDecorateHome);
const loadPcNavigation = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcNavigation }));
const PcNavigation = lazy(loadPcNavigation);
const loadPcCatFloor = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcCatFloor }));
const PcCatFloor = lazy(loadPcCatFloor);
const loadPcCustomPage = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcCustomPage }));
const PcCustomPage = lazy(loadPcCustomPage);
const loadPcProductStyle = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcProductStyle }));
const PcProductStyle = lazy(loadPcProductStyle);
const loadPcSearchDecorate = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcSearchDecorate }));
const PcSearchDecorate = lazy(loadPcSearchDecorate);
const loadPcLoginDecorate = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcLoginDecorate }));
const PcLoginDecorate = lazy(loadPcLoginDecorate);
const loadPcSearchStyle = () => import('./pages/DecoratePcPages').then((m) => ({ default: m.PcSearchStyle }));
const PcSearchStyle = lazy(loadPcSearchStyle);
const loadConsumerRanking = () => import('./pages/PanelStatisticsPages').then((m) => ({ default: m.ConsumerRanking }));
const ConsumerRanking = lazy(loadConsumerRanking);
const loadSaleTargets = () => import('./pages/PanelStatisticsPages').then((m) => ({ default: m.SaleTargets }));
const SaleTargets = lazy(loadSaleTargets);
const loadStatisticsGoods = () => import('./pages/PanelStatisticsPages').then((m) => ({ default: m.StatisticsGoods }));
const StatisticsGoods = lazy(loadStatisticsGoods);
const loadStatisticsUser = () => import('./pages/PanelStatisticsPages').then((m) => ({ default: m.StatisticsUser }));
const StatisticsUser = lazy(loadStatisticsUser);
const loadNewMembers = () => import('./pages/PanelChartPages').then((m) => ({ default: m.NewMembers }));
const NewMembers = lazy(loadNewMembers);
const loadStatisticsAccess = () => import('./pages/PanelChartPages').then((m) => ({ default: m.StatisticsAccess }));
const StatisticsAccess = lazy(loadStatisticsAccess);
const loadStatisticsOrder = () => import('./pages/PanelChartPages').then((m) => ({ default: m.StatisticsOrder }));
const StatisticsOrder = lazy(loadStatisticsOrder);
const loadStatisticsSale = () => import('./pages/PanelChartPages').then((m) => ({ default: m.StatisticsSale }));
const StatisticsSale = lazy(loadStatisticsSale);
const loadStatementDetails = () => import('./pages/FinanceStatementPages').then((m) => ({ default: m.StatementDetails }));
const StatementDetails = lazy(loadStatementDetails);
const loadShopWithdrawApplies = () => import('./pages/FinanceStatementPages').then((m) => ({ default: m.ShopWithdrawApplies }));
const ShopWithdrawApplies = lazy(loadShopWithdrawApplies);
const loadVendorWithdrawApplies = () => import('./pages/FinanceStatementPages').then((m) => ({ default: m.VendorWithdrawApplies }));
const VendorWithdrawApplies = lazy(loadVendorWithdrawApplies);
const loadVendorStatementDownload = () => import('./pages/FinanceStatementPages').then((m) => ({ default: m.VendorStatementDownload }));
const VendorStatementDownload = lazy(loadVendorStatementDownload);
const loadVendorWithdrawSummary = () => import('./pages/FinanceStatementPages').then((m) => ({ default: m.VendorWithdrawSummary }));
const VendorWithdrawSummary = lazy(loadVendorWithdrawSummary);
const loadAdminMerchantSettings = () => import('./pages/AdminMerchantSettings');
const AdminMerchantSettings = lazy(loadAdminMerchantSettings);
const loadStaffFundSettings = () => import('./pages/StaffFundSettings');
const StaffFundSettings = lazy(loadStaffFundSettings);
const loadDeliverOrders = () => import('./pages/DeliverOrders');
const DeliverOrders = lazy(loadDeliverOrders);
const loadAftersalesOrders = () => import('./pages/AftersalesOrders');
const AftersalesOrders = lazy(loadAftersalesOrders);
const loadOrderExport = () => import('./pages/OrderExport');
const OrderExport = lazy(loadOrderExport);
const loadProxyShopping = () => import('./pages/ProxyShopping');
const ProxyShopping = lazy(loadProxyShopping);
const loadGrabHall = () => import('./pages/GrabHall');
const GrabHall = lazy(loadGrabHall);
const loadProxyHall = () => import('./pages/ProxyHall');
const ProxyHall = lazy(loadProxyHall);
const loadCoupons = () => import('./pages/Coupons');
const Coupons = lazy(loadCoupons);
const loadRechargeSettings = () => import('./pages/RechargeSettings');
const RechargeSettings = lazy(loadRechargeSettings);
const loadRechargeGiftRecords = () => import('./pages/RechargeGiftRecords');
const RechargeGiftRecords = lazy(loadRechargeGiftRecords);
const loadProductActivityNotes = () => import('./pages/ProductActivityNotes');
const ProductActivityNotes = lazy(loadProductActivityNotes);
const loadMarketingDistribution = () => import('./pages/MarketingDistribution');
const MarketingDistribution = lazy(loadMarketingDistribution);
const loadPointsExchanges = () => import('./pages/PointsExchanges');
const PointsExchanges = lazy(loadPointsExchanges);
const loadProductGifts = () => import('./pages/ProductGifts');
const ProductGifts = lazy(loadProductGifts);
const loadSeckills = () => import('./pages/Seckills');
const Seckills = lazy(loadSeckills);
const loadAuctionItems = () => import('./pages/AuctionItems');
const AuctionItems = lazy(loadAuctionItems);
const loadAuctionSessions = () => import('./pages/AuctionSessions');
const AuctionSessions = lazy(loadAuctionSessions);
const loadAuctionDeposits = () => import('./pages/AuctionDeposits');
const AuctionDeposits = lazy(loadAuctionDeposits);
const loadAuctionBreaches = () => import('./pages/AuctionBreaches');
const AuctionBreaches = lazy(loadAuctionBreaches);
const loadAuctionSettings = () => import('./pages/AuctionSettings');
const AuctionSettings = lazy(loadAuctionSettings);
const loadTimeDiscounts = () => import('./pages/TimeDiscounts');
const TimeDiscounts = lazy(loadTimeDiscounts);
const loadProductPromotions = () => import('./pages/ProductPromotions');
const ProductPromotions = lazy(loadProductPromotions);
const loadGroupons = () => import('./pages/Groupons');
const Groupons = lazy(loadGroupons);
const loadInventoryQuery = () => import('./pages/InventoryQuery');
const InventoryQuery = lazy(loadInventoryQuery);
const loadProductInventoryLogs = () => import('./pages/ProductInventoryLogs');
const ProductInventoryLogs = lazy(loadProductInventoryLogs);
const loadInventoryAdjustments = () => import('./pages/InventoryAdjustments');
const InventoryAdjustments = lazy(loadInventoryAdjustments);
const loadStockRecords = () => import('./pages/StockRecords');
const StockRecords = lazy(loadStockRecords);
const loadInventoryTransfers = () => import('./pages/InventoryTransfers');
const InventoryTransfers = lazy(loadInventoryTransfers);
const loadEnquiries = () => import('./pages/Enquiries');
const Enquiries = lazy(loadEnquiries);
const loadStockWarnings = () => import('./pages/StockWarnings');
const StockWarnings = lazy(loadStockWarnings);
const loadUserCertifications = () => import('./pages/UserCertifications');
const UserCertifications = lazy(loadUserCertifications);
const loadMemberTags = () => import('./pages/MemberTags');
const MemberTags = lazy(loadMemberTags);
const loadFeedbacks = () => import('./pages/Feedbacks');
const Feedbacks = lazy(loadFeedbacks);
const loadMessageLogs = () => import('./pages/MessageLogs');
const MessageLogs = lazy(loadMessageLogs);
const loadMemberLevels = () => import('./pages/MemberLevels');
const MemberLevels = lazy(loadMemberLevels);
const loadShopMemberSettings = () => import('./pages/ShopMemberSettings');
const ShopMemberSettings = lazy(loadShopMemberSettings);
const loadShopCustomers = () => import('./pages/ShopCustomers');
const ShopCustomers = lazy(loadShopCustomers);
const loadCustomerBlacklist = () => import('./pages/CustomerBlacklist');
const CustomerBlacklist = lazy(loadCustomerBlacklist);
const loadUserAuthenticationSettings = () => import('./pages/UserAuthenticationSettings');
const UserAuthenticationSettings = lazy(loadUserAuthenticationSettings);
const loadMemberLevelPros = () => import('./pages/MemberLevelPros');
const MemberLevelPros = lazy(loadMemberLevelPros);
const loadArticleCategories = () => import('./pages/ArticleCategories');
const ArticleCategories = lazy(loadArticleCategories);
const loadKefuList = () => import('./pages/KefuList');
const KefuList = lazy(loadKefuList);
const loadKefuAccessSettings = () => import('./pages/KefuAccessSettings');
const KefuAccessSettings = lazy(loadKefuAccessSettings);
const loadKefuQuickReplies = () => import('./pages/KefuQuickReplies');
const loadAiKnowledge = () => import('./pages/AiKnowledge');
const AiKnowledge = lazy(loadAiKnowledge);
const KefuQuickReplies = lazy(loadKefuQuickReplies);
const loadKefuAccountInfo = () => import('./pages/KefuAccountInfo');
const KefuAccountInfo = lazy(loadKefuAccountInfo);
const loadWechatLives = () => import('./pages/WechatLives');
const WechatLives = lazy(loadWechatLives);
const loadProductGovernOverview = () => import('./pages/ProductGovernOverview');
const ProductGovernOverview = lazy(loadProductGovernOverview);
const loadAiKefuReceptionSettings = () => import('./pages/AiKefuReceptionSettings');
const AiKefuReceptionSettings = lazy(loadAiKefuReceptionSettings);
const loadAiReceptionRecords = () => import('./pages/AiReceptionRecords');
const AiReceptionRecords = lazy(loadAiReceptionRecords);
const loadAiServiceSettings = () => import('./pages/AiServiceSettings');
const AiServiceSettings = lazy(loadAiServiceSettings);
const loadInvoiceSettings = () => import('./pages/InvoiceSettings');
const InvoiceSettings = lazy(loadInvoiceSettings);
const loadWechatLiveGoods = () => import('./pages/WechatLiveGoods');
const WechatLiveGoods = lazy(loadWechatLiveGoods);
const loadVideoNumbers = () => import('./pages/VideoNumbers');
const VideoNumbers = lazy(loadVideoNumbers);
const loadAuthorities = () => import('./pages/Authorities');
const Authorities = lazy(loadAuthorities);
const loadMaterialCenter = () => import('./pages/MaterialCenter');
const MaterialCenter = lazy(loadMaterialCenter);
const loadSupplyChainPage = () => import('./pages/SupplyChainPages');
const SupplyChainPage = lazy(loadSupplyChainPage);
const loadCreditOrders = () => import('./pages/CreditPages').then((m) => ({ default: m.CreditOrders }));
const CreditOrders = lazy(loadCreditOrders);
const loadCreditUsers = () => import('./pages/CreditPages').then((m) => ({ default: m.CreditUsers }));
const CreditUsers = lazy(loadCreditUsers);
const loadCreditSettlements = () => import('./pages/CreditPages').then((m) => ({ default: m.CreditSettlements }));
const CreditSettlements = lazy(loadCreditSettlements);
const loadProductBatch = () => import('./pages/ProductBatch');
const ProductBatch = lazy(loadProductBatch);
const loadInventoryCalendars = () => import('./pages/InventoryCalendars');
const InventoryCalendars = lazy(loadInventoryCalendars);
const loadShopList = () => import('./pages/ShopList');
const ShopList = lazy(loadShopList);
const loadShopLabelManage = () => import('./pages/ShopLabelManage');
const ShopLabelManage = lazy(loadShopLabelManage);
const loadSalesmanShopManage = () => import('./pages/SalesmanShopManage');
const SalesmanShopManage = lazy(loadSalesmanShopManage);
const loadShopMiniProgramManage = () => import('./pages/ShopMiniProgramManage');
const ShopMiniProgramManage = lazy(loadShopMiniProgramManage);
const loadMerchantApplies = () => import('./pages/MerchantApplies');
const MerchantApplies = lazy(loadMerchantApplies);
const loadMerchants = () => import('./pages/Merchants');
const Merchants = lazy(loadMerchants);
const loadInvestmentContent = () => import('./pages/InvestmentContent');
const InvestmentContent = lazy(loadInvestmentContent);
const loadVendorList = () => import('./pages/VendorList');
const VendorList = lazy(loadVendorList);
const loadVendorProducts = () => import('./pages/VendorProducts');
const VendorProducts = lazy(loadVendorProducts);
const loadVendorOrders = () => import('./pages/VendorOrders');
const VendorOrders = lazy(loadVendorOrders);
const loadPlaceholder = () => import('./pages/Placeholder');
const Placeholder = lazy(loadPlaceholder);

/**
 * 页面 chunk 加载器注册表（2026-12-09 切页流畅度第二包 A 项）：上方每个
 * lazy() 的动态 import 工厂已收拢为 load<组件名> 加载器，本表把页面键映射
 * 到对应加载器，供 changePage 在提交切换前先行触发目标 chunk 加载（学原版
 * tigshop Vue Router 的导航提交语义：新页就绪前旧页停留）。新增页面时，
 * lazy 声明与本表两处一起加。
 */
const PAGE_CHUNK_LOADERS: Record<string, () => Promise<unknown>> = {
  EmployeeLogManagement: loadAdminLogs,
  EmployeeManagement: loadShopStaffManage,
  ShopInfoManage: loadShopInfoDashboard,
  ShopTeamManage: loadShopTeamSettings,
  accountListManage: () => Promise.all([loadVendorAccountListManage(), loadShopAccountListManage()]),
  accountManage: loadAccountManage,
  accountPanelManage: loadAccountPanel,
  accountSecuritySettings: loadAccountSecuritySettings,
  adCampaignManage: loadAdCampaignManage,
  adPromotionManage: loadAdPromotionManage,
  adSettingsManage: loadAdSettingsPage,
  adminLogManage: loadAdminLogs,
  adminMerchantManage: loadMerchants,
  adminMerchantSettingsManage: loadAdminMerchantSettings,
  adminRoleManage: loadRoles,
  adminUserManage: loadAdminUsers,
  afterSaleService: loadAgreementPage,
  afterSalesServiceManage: loadAutoConfigPage,
  afterSalesTemplateManage: loadAutoConfigPage,
  aftersalesManage: loadAftersalesOrders,
  aiAssistant: loadAiAssistant,
  aiAssistantManage: loadAiAssistant,
  aiChannels: loadAiChannels,
  aiGuideSettings: loadAiGuideSettings,
  aiImageSettingManage: loadAiImageSetting,
  aiMcpApprovals: loadAiMcpApprovals,
  aiMcpLogs: loadAiMcpLogs,
  aiMcpManage: loadAiMcpSettings,
  aiMcpSettings: loadAiMcpSettings,
  aiUsage: loadAiUsage,
  analysisTableManage: loadSalesmanAnalysisTable,
  appVersionManage: loadAppVersion,
  applyManage: loadMerchantApplies,
  areaCodeManage: loadAreaCode,
  articleCategoryManage: loadArticleCategories,
  auctionBreachManage: loadAuctionBreaches,
  auctionDepositManage: loadAuctionDeposits,
  auctionItemManage: loadAuctionItems,
  auctionSessionManage: loadAuctionSessions,
  auctionSettings: loadAuctionSettings,
  authorityManage: loadAuthorities,
  balanceManage: () => Promise.all([loadVendorBalanceManage(), loadShopBalanceManage()]),
  baseBasicManage: loadAutoConfigPage,
  baseNoticeManage: loadNoticeSettings,
  baseOrderManage: loadAutoConfigPage,
  baseProductManage: loadAutoConfigPage,
  baseReceiptManage: loadReceiptPrintersPage,
  baseShoppingManage: loadAutoConfigPage,
  bindShopManager: loadVendorBindShopManage,
  brandManage: loadBrands,
  buyStyleSettings: loadBuyStyleSettings,
  buyerShowManage: loadBuyerShow,
  categoryFeeRuleManage: loadCategoryFeeRules,
  categoryManage: loadCategories,
  classifyManage: loadClassifyDecorate,
  clientReleaseManage: loadClientRelease,
  commentManage: loadComments,
  consumerRanking: loadConsumerRanking,
  content: loadContent,
  copyright: loadLicensedPage,
  couponManage: loadCoupons,
  currencyManagementManage: loadCurrencyManagement,
  customerBlacklistManage: loadCustomerBlacklist,
  customerService0: loadKefuWorkbench,
  customerTransactionsManage: loadCustomerTransactions,
  cycleBuyManage: loadDeliverOrders,
  decorate0: loadThemeStyle,
  dashboard: loadDashboard,
  dashboardManage: () => Promise.all([loadVendorDashboardManage(), loadShopDashboardManage()]),
  deliverManage: loadDeliverOrders,
  deliveryFundSettingsManage: loadStaffFundSettings,
  deliveryOrderManage: loadDeliveryOrderManage,
  deliveryStaffWithdrawManage: loadDeliveryStaffWithdraw,
  deliverymanList: loadDeliverymanList,
  depositAccountManage: loadDepositQuery,
  depositLogManage: loadDepositLogs,
  depositPayeeAccountManage: loadDepositAccounts,
  depositPaymentAuditManage: loadDepositAudit,
  depositRuleManage: loadDepositRules,
  depositSettingManage: loadDepositSettings,
  distributionCommissionManage: loadDistributionCommission,
  eCardManage: loadECard,
  enquiryManage: loadEnquiries,
  exchangeOrderManage: loadDeliverOrders,
  federationSettings: loadFederationSettings,
  feedKeyManage: loadFeedKeys,
  feedbackManage: loadFeedbacks,
  financialLogManage: () => Promise.all([loadVendorFinancialLogManage(), loadShopFinancialLogSelfManage()]),
  fontSettings: loadFontSettings,
  friendLinksManage: loadFriendLinks,
  fullReductionManage: loadProductPromotions,
  giftCardManage: loadGiftCards,
  giftOrderSettings: loadGiftOrderSettings,
  globalSetting: loadAutoConfigPage,
  grouponPromotionManage: loadGroupons,
  h5DecorateEditor: loadH5DecorateEditor,
  homeServiceManage: loadHomeService,
  hubAggregation: loadHubAggregation,
  hubConfig: loadHubConfig,
  hubCredentials: loadHubCredentials,
  hubLinks: loadHubLinks,
  hubMembers: loadHubMembers,
  hubOrders: loadHubOrders,
  hubPairing: loadHubPairing,
  hubSettlement: loadHubSettlement,
  hubSso: loadHubSso,
  hubWallet: loadHubWallet,
  hubXOrders: loadHubXOrders,
  imWorkbench: loadKefuWorkbenchStandalone,
  imageSearchManage: loadImageSearchManage,
  integralLogManage: loadIntegralLogs,
  intraCityDeliveryManage: loadIntraCityDelivery,
  inventoryAdjustmentManage: loadInventoryAdjustments,
  inventoryGoodsArePutIntoStorageManage: loadStockRecords,
  inventoryGoodsArePutOutOfStorageManage: loadStockRecords,
  inventoryQueryManage: loadInventoryQuery,
  investmentManage: loadInvestmentContent,
  kefuAccessSetting: loadKefuAccessSettings,
  kefuAccountInfo: loadKefuAccountInfo,
  kefuH5: loadKefuH5Workbench,
  kefuHistoryList: loadKefuHistory,
  kefuManageList: loadKefuList,
  kefuQuickReply: loadKefuQuickReplies,
  aiKnowledgeList: loadAiKnowledge,
  kefuSetting: loadKefuSettings,
  kitchenBoard: loadKitchenBoard,
  languagesListManage: loadLanguagesList,
  levelManageManage: loadMemberLevels,
  licensed: loadLicensedPage,
  limitdiscountManage: loadTimeDiscounts,
  loginSetting: loadAutoConfigPage,
  logisticsCompanyConfigManage: loadLogisticsSettings,
  logisticsCompanyManage: loadLogisticsCompanies,
  logisticsManage: loadShippingSettingsPage,
  lotteryManage: loadLottery,
  productActivityNotes: loadProductActivityNotes,
  marketingDistributionManage: loadMarketingDistribution,
  materialCategoryManage: loadSalesmanMaterialCategory,
  materialCenter: loadMaterialCenter,
  materialManage: loadSalesmanMaterial,
  memberTagManage: loadMemberTags,
  members: loadMembers,
  merchantApplicationManage: loadMerchantApplications,
  merchantApplyManage: loadMerchantApplies,
  messageLogManage: loadMessageLogs,
  messageTypeManage: loadMessageTypes,
  mobileDecorateManage: loadMobileDecoratePages,
  mobileCatNavManage: loadMobileCatNav,
  mobileNavManage: loadMobileNav,
  mobileSearchStyleManage: loadMobileSearchStyle,
  mobileSplashAdManage: loadMobileSplashAd,
  mobileSplashAdManage2: loadMobileSplashAd,
  mobileUserManage: loadMobileUserDecorate,
  mobileuserUserOverseasManage: loadMobileUserOverseas,
  myLinks: loadMyLinks,
  newMembers: loadNewMembers,
  offlinePaymentClaimManage: loadOfflinePaymentClaimManage,
  opsCodeSettings: loadOpsCodeSettings,
  seoCheckManage: loadSeoCheckPage,
  delayedTaskManage: loadDelayedTasks,
  productAuditManage: loadProductAuditQueue,
  productOverviewManage: loadProductGovernOverview,
  liveManage: loadWechatLives,
  aiKefuSetting: loadAiKefuReceptionSettings,
  aiReceptionRecord: loadAiReceptionRecords,
  aiFeatures: loadAiServiceSettings,
  aiSafety: loadAiServiceSettings,
  invoiceSettingManage: loadInvoiceSettings,
  logisticsApiLogManage: loadLogisticsApiLogs,
  orderExportManage: loadOrderExport,
  orderInvoiceManage: loadOrderInvoiceList,
  invoiceCorrectionManage: loadInvoiceCorrectionList,
  invoiceSubjectManage: loadInvoiceSubjectList,
  mailTemplateManage: loadMailTemplateList,
  printLogManage: loadPrintLogList,
  pushLogManage: loadPushLogList,
  orders: loadOrders,
  orgOverview: loadOrgOverview,
  paidCancelRefundSettings: loadPaidCancelRefundSettings,
  payLogManage: loadPayLogs,
  paymentSetting: loadPaymentSettings,
  pcCatFloorManage: loadPcCatFloor,
  pcDecorateEditor: loadPcDecorateEditor,
  pcLoginDecorateManage: loadPcLoginDecorate,
  pcDecorateCustomManage: loadPcCustomPage,
  pcDecorateManage: loadPcDecorateHome,
  pcNavigationManage: loadPcNavigation,
  pcProductStyleManage: loadPcProductStyle,
  pcSearchDecorateManage: loadPcSearchDecorate,
  pcSearchStyleManage: loadPcSearchStyle,
  performanceSettlementManage: loadSalesmanPerformanceSettlement,
  performanceSettlementSettingManage: loadSalesmanSettlementSetting,
  personalizedManage: loadAutoConfigPage,
  platformAnnouncement: loadPlatformAnnouncements,
  pointsExchangeManage: loadPointsExchanges,
  pos0: loadPosWorkbench,
  posCashierDeviceList: loadCashierDevices,
  posCashierList: loadPosCashierList,
  posOrderSetting: loadAutoConfigPage,
  posReceiptPrint: loadReceiptPrintersPage,
  premiumMemberManage: loadPremiumMembers,
  premiumMemberRightManage: loadPremiumMemberRights,
  priceDisplaySettings: loadPriceDisplaySettings,
  printDesignerManage: loadPrintDesigner,
  privacyAgreement: loadAgreementPage,
  productAttributesTplManage: loadAttributesTemplates,
  productBatchAddManage: loadProductBatch,
  productBatchEditManage: loadProductBatch,
  productBatchExportManage: loadProductBatch,
  productGiftManage: loadProductGifts,
  productGroupManage: loadProductGroups,
  productInventoryLogManage: loadProductInventoryLogs,
  productServicesManage: loadProductServices,
  products: loadProducts,
  profitSharingSettlementManage: loadProfitSharing,
  profitsharingSettingManage: loadProfitSharingSettings,
  promoteModeManage: loadSalesmanPromoteMode,
  promoterManage: loadSalesmanPromoters,
  promotion0: loadPromotionOverview,
  promotion2: loadPromotionStyle,
  promotionStyleManage: loadPromotionStyle,
  proxyHallManage: loadProxyHall,
  grabHallManage: loadGrabHall,
  proxyShoppingManage: loadProxyShopping,
  purchaseOrderManage: loadPurchaseOrders,
  // FIX2-B 供应商端三菜单承接（059 死种子接通）：复用采购页，
  // 后端强制供应商本家作用域，前端隐藏买方动作。
  vendorPurchaseOrderManage: loadPurchaseOrders,
  vendorPurchaseReconciliationManage: loadPurchaseReconciliation,
  vendorPurchaseReturnManage: loadPurchaseReturns,
  purchaseReceiptManage: loadPurchaseInbound,
  purchaseReconciliationManage: loadPurchaseReconciliation,
  purchaseReturnManage: loadPurchaseReturns,
  purchaseSettingManage: loadPurchaseSetting,
  rankingTableManage: loadSalesmanRankingTable,
  rechargeGiftRecordManage: loadRechargeGiftRecords,
  rechargeSettingManage: loadRechargeSettings,
  refundApplyManage: loadRefundApplyList,
  refundLogManage: loadRefundLogs,
  regionManage: loadRegions,
  rewardGiftManage: loadRewardGift,
  riderTrackManage: loadRiderTrackManage,
  saleTargets: loadSaleTargets,
  salesman0: loadSalesmanOverview,
  salesmanDetailedManage: loadSalesmanDetailed,
  salesmanNoticeManage: loadSalesmanNotice,
  salesmanProductManage: loadSalesmanProducts,
  salesmanShopManage: loadSalesmanShopManage,
  seckillManage: loadSeckills,
  selfVendorCategoryManage: loadSupplierCategories,
  selfVendorManage: loadSupplierList,
  selfVendorProductManage: loadSupplierProducts,
  seoSettings: loadAutoConfigPage,
  seoTdkManage: loadSeoTemplateEditor,
  serverFundSettingsManage: loadStaffFundSettings,
  serverStaffWithdrawManage: loadServerStaffWithdraw,
  serviceAgreement: loadAgreementPage,
  servicemanList: loadServicemanList,
  shippingTplManage: loadShippingTemplates,
  shippingTypeManage: loadShippingTypes,
  shopAccountManage: loadShopAccountOverview,
  shopDepositManage: loadShopDepositManage,
  shopFundsManage: loadShopFundsManage,
  shopGroupManage: loadShopGroupManage,
  shopLabelManage: loadShopLabelManage,
  shopManage: loadShopList,
  shopMemberCustomerManage: loadShopCustomers,
  shopMemberSettingManage: loadShopMemberSettings,
  shopMiniProgramManage: loadShopMiniProgramManage,
  shopProductCategoryManage: loadShopProductCategoryManage,
  shopSettingsManage: loadShopSettings,
  shopTipManage: loadShopTipManage,
  shopWithdrawApplyManage: loadShopWithdrawApplies,
  shopWithdrawApplySummary: loadShopWithdrawApplySummary,
  signInSettingManage: loadSignInSetting,
  siteClone: loadSiteClone,
  staffApplyManage: loadStaffApplyManage,
  staffFundWalletLogManage: loadStaffWalletLogs,
  staffFundWalletManage: loadStaffFundWallet,
  statementDetails: loadStatementDetails,
  statementDownload: loadStatementDownload,
  statisticsAccess: loadStatisticsAccess,
  statisticsGoods: loadStatisticsGoods,
  statisticsOrder: loadStatisticsOrder,
  statisticsSale: loadStatisticsSale,
  statisticsUser: loadStatisticsUser,
  stockWarningManage: loadStockWarnings,
  storeAmapSetting: loadAutoConfigPage,
  storeAppointmentTplManage: loadStoreAppointmentTemplates,
  storeAreaManage: loadStoreAreas,
  storeEntryRuleSetting: loadStoreEntryRuleSetting,
  storeInventoryCalendarManage: loadInventoryCalendars,
  storeInventoryTransferManage: loadInventoryTransfers,
  storeListManage: loadStoreList,
  storeMapManage: loadStoreMapDistribution,
  storePickupSettingManage: loadStorePickupSetting,
  storeSelfPackListManage: loadSelfPackList,
  storeSettingsManage: loadStoreSettings,
  storeTipManage: loadStoreTips,
  storeWorkbench: loadStoreWorkbench,
  subMerchantManage: loadSubMerchants,
  subgroupManage: loadSalesmanSubgroup,
  systemMode: loadSystemModeSettings,
  platformMode: loadPlatformModeSettings,
  systemUpdate: loadSystemUpdate,
  takeoutManage: loadTakeoutManage,
  taxRateManage: loadTaxRates,
  termMemberManage: loadCreditUsers,
  termOrderManage: loadCreditOrders,
  termPayManage: loadCreditSettlements,
  translationContentManage: loadTranslationContent,
  upstreamSourceManage: loadUpstreamSources,
  fulfillmentTemplateManage: loadFulfillmentTemplates,
  userAuthenticationManage: loadUserAuthenticationSettings,
  userBalanceLogManage: loadBalanceLogs,
  userCashLogManage: loadUserCashLogs,
  vendorSettlementManage: loadVendorSettlementStatements,
  userCertificationManage: loadUserCertifications,
  userInvoiceManage: loadUserInvoiceList,
  userLevelProManage: loadMemberLevelPros,
  userRechargeOrderManage: loadRechargeOrderList,
  userWithdrawApplyManage: loadWithdrawApplyList,
  vendorAccountManage: loadVendorAccountManage,
  vendorDepositManage: loadVendorDepositManage,
  vendorFinancialLogManage: loadVendorFinancialLogManage,
  vendorFundsManage: loadVendorFundsManage,
  vendorInfoManage: loadVendorInfoManage,
  vendorListManage: loadVendorList,
  vendorOrderManage: loadVendorOrders,
  vendorProductManage: loadVendorProducts,
  vendorProductStockManage: loadVendorProductStockManage,
  vendorSettingManage: loadAutoConfigPage,
  vendorStatementDetails: loadStatementDetails,
  vendorStatementDownload: loadVendorStatementDownload,
  vendorStockLogManage: loadVendorStockLogManage,
  vendorUserManage: loadVendorStaffManage,
  vendorWithdrawApplyManage: loadVendorWithdrawApplies,
  vendorWithdrawApplySummary: loadVendorWithdrawSummary,
  verbalAssociationManage: loadVerbalAssociation,
  videoNumber: loadVideoNumbers,
  videoNumberManage: loadVideoNumbers,
  voiceBroadcastManage: loadVoiceBroadcast,
  wechatAutoReply: loadWechatAutoReply,
  wechatKeywordReply: loadWechatKeywordReply,
  wechatLive: loadWechatLives,
  wechatLiveMiniAppSetting: loadWechatLiveMiniAppSetting,
  wechatLiveProduct: loadWechatLiveGoods,
  wechatMenu: loadWechatMenu,
  wholesaleProductManage: loadWholesaleProducts,
  wholesaleSettingManage: loadWholesaleSetting,
  wholesaleSummaryManage: loadWholesaleSummary,
  wholesalerGradeManage: loadWholesalerGrades,
  wholesalerManage: loadWholesalers,
  withdrawManage: () => Promise.all([loadVendorWithdrawManage(), loadShopWithdrawManage()]),
  withdrawalSettingManage: loadWithdrawalSettings,
};

import { pageTitles } from './config/adminMenu';
import { configSections } from './config/configSections';
import { configHelp } from './config/configHelp';
import { configActions } from './config/configActions';
import type { ConfigAction } from './pages/AutoConfigPage';

type ConfigPageDef = {
  title: string;
  getApi: string;
  saveApi: string;
  sections?: Array<{ title: string; fields: string[] }>;
  /** 严格分区：只展示 sections 字段（共用接口拆页时用，见 AutoConfigPage）。 */
  sectionsOnly?: boolean;
  rules?: Record<string, ConfigFieldRule>;
  fieldGroups?: ConfigFieldGroup[];
  controls?: Record<string, 'radio' | 'switch' | 'segmented' | 'color' | 'options' | 'multi' | 'select' | 'richtext' | 'textarea'>;
  options?: Record<string, Array<{ label: string; value: string | number; color?: string }>>;
  hiddenFields?: string[];
  fieldHelp?: Record<string, string>;
  labels?: Record<string, string>;
  renderers?: Record<string, (context: ConfigRendererContext) => ReactNode>;
  numberLimits?: Record<string, ConfigNumberLimit>;
  adjustValues?: (
    key: string,
    value: unknown,
    values: Record<string, unknown>,
  ) => Record<string, unknown> | void;
  validate?: (values: Record<string, unknown>) => string | null | undefined;
  /** 旧版配置页里的按钮型功能（密钥、批量更新、测试邮件等），由 AutoConfigPage 统一渲染。 */
  actions?: ConfigAction[];
  modern?: boolean;
};

/** 多选字段的值可能是数组，也可能是逗号分隔字符串（AutoConfigPage 的 multi 控件）。 */
function splitMultiValue(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  return String(value ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * 售后说明（原版商品管理 > 商品售后服务，AfterSalesService.vue）：
 * 控制商品详情页售后服务选项显隐 + 富文本说明内容，与商品服务
 * （productServicesManage，服务标签列表）是两个独立页，不互相覆盖。
 * 商城入口 afterSalesServiceManage 与设置入口 afterSalesTemplateManage
 * 共用同一份定义、同一组接口，避免两处改同一份数据口径漂移。
 */
const afterSalesNotePage: ConfigPageDef = {
  title: '售后说明',
  getApi: '/setting/config/afterSalesSettings',
  saveApi: '/setting/config/saveAfterSales',
  labels: {
    showTemplateContent: '是否展示售后说明',
    templateContent: '售后说明内容',
  },
  controls: {
    showTemplateContent: 'switch',
    templateContent: 'richtext',
  },
  rules: {
    templateContent: { visibleWhen: { field: 'showTemplateContent', equals: true } },
  },
  fieldHelp: {
    showTemplateContent: '此功能控制商品详情页售后服务选项的显隐',
    templateContent: '展示在商品详情页售后服务页签的富文本内容，建议填写退换货政策、保修说明等',
  },
};

const configPages: Record<string, ConfigPageDef> = {
  storeSettingsManage: {
    title: '门店设置',
    getApi: '/setting/config/storeSettings',
    saveApi: '/setting/config/saveStore',
    controls: {
      storePostAllocationStatus: 'radio',
      storeIndependentGoods: 'switch',
      shopProductNeedCheck: 'switch',
      storeAssignProductName: 'switch',
      storeAssignProductImage: 'switch',
      storeAssignProductPrice: 'radio',
      storeUseSoloProductStock: 'switch',
      storeUseTotalProductStock: 'switch',
      storeAssignDeliveryServiceFee: 'radio',
      storeAssignServerServiceFee: 'radio',
      storeCustomSubmitShippingType: 'radio',
      storeShowOtherCityStore: 'radio',
      regionIsolation: 'radio',
    },
    options: {
      storePostAllocationStatus: [
        { label: '上架', value: 1 },
        { label: '下架', value: 0 },
      ],
      storeAssignProductPrice: [
        { label: '使用总部/区域统一售价', value: 0 },
        { label: '使用门店独立售价', value: 1 },
      ],
      storeAssignDeliveryServiceFee: [
        { label: '使用总部统一配置', value: 0 },
        { label: '使用门店独立配置', value: 1 },
      ],
      storeAssignServerServiceFee: [
        { label: '使用总部统一配置', value: 0 },
        { label: '使用门店独立配置', value: 1 },
      ],
      storeCustomSubmitShippingType: [
        { label: '自提优先', value: 0 },
        { label: '配送优先', value: 1 },
        { label: '同城优先', value: 2 },
      ],
      storeShowOtherCityStore: [
        { label: '显示', value: 1 },
        { label: '不显示', value: 0 },
      ],
      regionIsolation: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 0 },
      ],
    },
    rules: {
      shopProductNeedCheck: { visibleWhen: { field: 'storeIndependentGoods', equals: 1 } },
    },
    fieldHelp: {
      maxRecommendProductCount: '商城中新品、推荐列表显示的商品数量',
      maxSubAdministrator: '当前店铺可配置的最大子管理员数',
      storePostAllocationStatus: '在将商品分配到组织时，可预设分配成功后商品在组织的上下架状态。',
      storeIndependentGoods: '开启后允许门店自建商品，关闭后门店不可自行创建商品。',
      shopProductNeedCheck: '门店发布商品的时候是否需要审核才能显示商品。开启为默认审核通过。',
      storeAssignProductName: '勾选后，门店可修改总部/区域分配商品的名称，不同步至门店。',
      storeAssignProductImage: '勾选后，门店可修改总部/区域分配商品的主图和详情页。',
      storeAssignProductPrice: '用统一售价时，门店商品销售价将取总部/区域设置的统一售价，门店不可修改。',
      storeAssignDeliveryServiceFee: '用统一配置时，门店配送费将取总部统一配置，门店端不可修改。',
      storeAssignServerServiceFee: '用统一配置时，门店服务费将取总部统一配置，门店端不可修改。',
      storeCustomSubmitShippingType: '商品存在多种配送方式时客户下单默认优先采用的方式。',
      storeShowOtherCityStore: '是否在地区中展示其他城市的门店。',
      regionIsolation:
        '开启后，买家只能看到自己所在地区的门店，以及这些门店有售的商品（平台自营商品不受影响）；未填写地区的门店将不可见。开启后「显示地区其他门店」对门店列表与最近门店不再生效。默认关闭。',
    },
  },

  vendorSettingManage: {
    title: '供应商设置',
    getApi: '/setting/config/vendorSettings',
    saveApi: '/setting/config/saveVendor',
    sections: [
      {
        title: '基本设置',
        fields: ['vendorProductNeedCheck', 'vendorProductAuditShelfType', 'vendorMaxSubAdministrator'],
      },
      {
        title: '价格设置',
        fields: ['vendorSetPriceType', 'vendorSetPriceAutoValue'],
      },
    ],
    controls: {
      vendorProductNeedCheck: 'switch',
      vendorProductAuditShelfType: 'radio',
      vendorSetPriceType: 'radio',
    },
    options: {
      vendorProductAuditShelfType: [
        { label: '自动上架', value: 1 },
        { label: '手动上架', value: 2 },
      ],
      vendorSetPriceType: [
        { label: '按比例', value: 1 },
        { label: '按固定数值加价', value: 2 },
        { label: '最大售卖金额', value: 3 },
      ],
    },
    rules: {
      vendorSetPriceAutoValue: { visibleWhen: { field: 'vendorSetPriceType', in: [1, 2] } },
    },
    fieldHelp: {
      vendorProductNeedCheck: '供应商发布商品的时候是否需要审核才能显示商品。开启为默认审核通过。',
      vendorProductAuditShelfType: '平台审核供应商商品通过后：自动上架立即上架供平台或门店选品；手动上架则审核通过后由供应商自行上架。',
      vendorMaxSubAdministrator: '当前供应商可配置最大子管理员数量',
      vendorSetPriceType: '设价方式：按比例以供货价为基数自动加价；按固定数值加价；或最大售卖金额。',
      vendorSetPriceAutoValue: '自动加价数值：按比例时为百分比，按固定数值时为金额。',
    },
  },

  posOrderSetting: {
    title: '收银设置',
    getApi: '/setting/config/getCashierOrderSettings',
    saveApi: '/setting/config/saveCashierOrderSettings',
    controls: {
      autoPrintOnlineOrder: 'options',
      autoPrintOfflineOrder: 'options',
      defaultCollectionMethod: 'options',
    },
    options: {
      autoPrintOnlineOrder: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 2 },
      ],
      autoPrintOfflineOrder: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 2 },
      ],
      defaultCollectionMethod: [
        { label: '现金支付', value: 1 },
        { label: '扫码支付', value: 2 },
        { label: '余额支付', value: 3 },
        { label: '积分支付', value: 4 },
      ],
    },
    fieldHelp: {
      autoEraseZero: '开启后订单结算时自动向下抹除零头',
      autoDeductionPoints: '开启后若商品设置了可使用积分抵扣，在结算时可自动抵扣金额',
      autoPrintOnlineOrder: '开启前请先前往小票打印页面配置相关参数',
      autoPrintOfflineOrder: '开启前请先前往小票打印页面配置相关参数',
      defaultCollectionMethod: '进入结算页面的默认付款方式',
      autoAddCartAfterScan: '扫码枪扫描商品条码并回车后自动加入购物车',
      posProductSource: '请选择至少一个商品来源',
      shopCommonRemarks: '收银机常用备注，一行一条',
    },
  },
  baseBasicManage: {
    title: '基础信息',
    getApi: '/setting/config/basicSettings',
    saveApi: '/setting/config/saveBasic',
    labels: {
      shopCompany: '版权信息',
      poweredBy: '技术支持标识',
      shopLogo: '商城LOGO-黑底',
      lightShopLogo: '商城LOGO-白底',
      closeOrder: '关闭下单',
    },
    hiddenFields: [
      'shopCompanyTxt',
      'defaultCopyright',
      'poweredByLogo',
      'defaultTechSupport',
      'businessLicense',
      'businessLicenseType',
      'ediLicense',
    ],
    controls: {
      poweredByStatus: 'radio',
      shopRegClosed: 'radio',
      closeOrder: 'radio',
    },
    renderers: {
      shopCompany: (context) => <CopyrightConfigField {...context} />,
      poweredBy: (context) => <TechSupportConfigField {...context} />,
      businessLicenseEnabled: (context) => <BusinessLicenseConfigField {...context} />,
      shopName: (context) => (
        <MultilingualInput value={String(context.value ?? '')} onChange={(next) => context.update('shopName', next)} />
      ),
      kefuAddress: (context) => (
        <MultilingualInput value={String(context.value ?? '')} onChange={(next) => context.update('kefuAddress', next)} />
      ),
      shopIcpNo: (context) => (
        <MultilingualInput value={String(context.value ?? '')} onChange={(next) => context.update('shopIcpNo', next)} />
      ),
    },
  },
  baseProductManage: {
    title: '商品设置',
    getApi: '/setting/config/productSettings',
    saveApi: '/setting/config/saveProduct',
    labels: {
      dollarSign: '商品货币符',
      dollarSignCn: '商品货币中文',
      snPrefix: '商品货号前缀',
      customProductNameLength: '商品名称长度',
      marketPriceRate: '市场价换算',
      productEditStockModify: '商品编辑库存是否可修改',
      specImageMode: '规格图片',
      showSelledCount: '显示销量',
      showMarketprice: '显示市场价',
      showSkuStock: '显示规格库存',
      isEnquiry: '是否开启询价功能',
      bulkPurchase: '商品规格显示批量采购',
      enableAttributeFilter: '显示筛选信息',
      productCommentEnabled: '是否开启商品评价',
      anonymousCommentEnabled: '是否开启匿名评价',
    },
    controls: {
      productRawImageDownloadEnabled: 'options',
      productRawImageDownloadChannels: 'multi',
      productRawImageDownloadScopes: 'multi',
      productEditStockModify: 'options',
      specImageMode: 'options',
      bulkPurchase: 'options',
      showSelledCount: 'options',
      showMarketprice: 'options',
      showSkuStock: 'options',
      isEnquiry: 'options',
      enableAttributeFilter: 'options',
      productCommentEnabled: 'options',
      anonymousCommentEnabled: 'options',
    },
    options: {
      productRawImageDownloadEnabled: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 0 },
      ],
      productRawImageDownloadChannels: [
        { label: 'PC网页', value: 'pc' },
        { label: '网页H5', value: 'h5' },
        { label: '微信小程序', value: 'miniProgram' },
        { label: 'APP', value: 'app' },
      ],
      productRawImageDownloadScopes: [
        { label: '商品主图', value: 'main' },
        { label: 'sku图', value: 'sku' },
        { label: '商品详情图', value: 'detail' },
      ],
      productEditStockModify: [
        { label: '是', value: 1 },
        { label: '否', value: 0 },
      ],
      specImageMode: [
        { label: '仅第一组规格可上传图片', value: 1 },
        { label: '全部规格可上传图片', value: 2 },
      ],
      bulkPurchase: [
        { label: '是', value: 1 },
        { label: '否', value: 0 },
      ],
      showSelledCount: [
        { label: '是', value: 1 },
        { label: '否', value: 0 },
      ],
      showSkuStock: [
        { label: '自动', value: 2 },
        { label: '始终显示', value: 1 },
        { label: '始终隐藏', value: 0 },
      ],
      showMarketprice: [
        { label: '是', value: 1 },
        { label: '否', value: 0 },
      ],
      isEnquiry: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 0 },
      ],
      enableAttributeFilter: [
        { label: '是', value: 1 },
        { label: '否', value: 0 },
      ],
      productCommentEnabled: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 0 },
      ],
      anonymousCommentEnabled: [
        { label: '开启', value: 1 },
        { label: '关闭', value: 0 },
      ],
    },
    fieldHelp: {
      productRawImageDownloadEnabled: '开启后，用户可在用户端商品详情页打包下载商品图片原图压缩包',
      productRawImageDownloadChannels: '勾选后，对应渠道用户端将显示商品原图下载入口',
      productRawImageDownloadScopes: '勾选后，所有商品自动打包对应商品图片内容',
    },
    rules: {
      anonymousCommentEnabled: {
        disabledWhen: { field: 'productCommentEnabled', notEquals: 1 },
      },
    },
    numberLimits: {
      customProductNameLength: { min: 0, max: 750, precision: 0, step: 1 },
      marketPriceRate: { min: 0, precision: 1, step: 0.1 },
    },
    adjustValues: (key, next, values) => {
      if (
        key === 'productCommentEnabled' &&
        Number(next) !== 1 &&
        Number(values.anonymousCommentEnabled) !== 0
      ) {
        return { anonymousCommentEnabled: 0 };
      }
      return undefined;
    },
    validate: (values) => {
      if (Number(values.productRawImageDownloadEnabled) !== 1) return null;
      if (!splitMultiValue(values.productRawImageDownloadChannels).length) {
        return '开启原图下载时，请至少选择一个渠道';
      }
      if (!splitMultiValue(values.productRawImageDownloadScopes).length) {
        return '开启原图下载时，请至少选择一种打包范围';
      }
      return null;
    },
  },
  baseShoppingManage: {
    title: '交易设置',
    getApi: '/setting/config/shoppingSettings',
    saveApi: '/setting/config/saveShopping',
    labels: {
      childAreaNeedRegion: '运费模板地区设置机制',
      integralName: '积分自定义名称',
      integralScale: '积分换算比例',
      orderSendPointNode: '赠送积分节点',
      orderSendPoint: '赠送积分',
      orderCompleteSendPointDays: '订单完成赠送积分天数',
      integralPercentBaseAmount: '积分抵扣基数金额',
      integralPercent: '积分支付比例',
      commentSendPoint: '评论商品赠送积分',
      showSendPoint: '晒单赠送积分',
      useQiandaoPoint: '签到赠送积分',
      continuousSignIn: '连续签到',
      canInvoice: '是否能开发票',
      invoiceAdded: '是否支持增值税专用发票',
      invoiceApplyNode: '可开票节点',
      invoiceApplyDeadlineDays: '发票申请期限（天）',
      invoiceAutoEnabled: '金财自动开票开关',
      invoiceJcskBaseUrl: '金财接口地址',
      invoiceJcskUsername: '金财账号',
      invoiceJcskPassword: '金财密码',
      invoiceJcskAppKey: '金财 AppKey',
      invoiceJcskAppSecret: '金财 AppSecret（16字节）',
      invoiceJcskApiVersion: '金财接口版本',
      invoiceJcskDigitalAccountId: '金财数电账号ID',
      invoiceSellerName: '开票销售方名称',
      invoiceSellerTaxNo: '开票销售方税号',
      invoiceTaxCode: '开票税收分类编码',
      invoiceTaxName: '开票税收分类名称',
      invoiceTaxRate: '开票税率',
      invoiceMaker: '开票人',
      returnConsignee: '回寄联系人设置',
      returnMobile: '回寄电话设置',
      returnAddress: '回寄地址设置',
    },
    controls: {
      orderSendPointNode: 'select',
      invoiceApplyNode: 'select',
    },
    options: {
      orderSendPointNode: [
        { label: '待发货', value: 1 },
        { label: '已发货', value: 2 },
        { label: '已完成', value: 3 },
      ],
      invoiceApplyNode: [
        { label: '不限制', value: 0 },
        { label: '支付后', value: 1 },
        { label: '确认收货后', value: 2 },
        { label: '订单完成后', value: 3 },
      ],
    },
    fieldHelp: {
      orderSendPointNode: '选择下单赠送积分的节点',
      invoiceApplyNode: '买家在订单达到该节点后才可申请发票，默认订单完成后',
      invoiceApplyDeadlineDays: '节点达成后多少天内可申请发票，0 表示不限制期限',
      orderCompleteSendPointDays: '选择已完成节点时，订单完成多少天后赠送积分',
      integralPercentBaseAmount: '每消费该金额最多可使用下方比例的积分',
    },
  },
  baseOrderManage: {
    title: '订单设置',
    getApi: '/setting/config/orderSettings',
    saveApi: '/setting/config/saveOrder',
    rules: {
      autoReturnGoods: { visibleWhen: { field: 'afterSalesReview', equals: 1 } },
      autoReturnGoodsDays: { disabledWhen: { field: 'autoReturnGoods', equals: 0 } },
    },
    controls: {
      afterSalesReasonEnabled: 'switch',
      returnRestockEnabled: 'switch',
      proxyCrossShopEnabled: 'switch',
      proxyHallEnabled: 'switch',
      proxyHallFallback: 'switch',
    },
    fieldHelp: {
      orderRescheduleMaxCount: '买家每单每类（预约/自提分开计）最多改约次数，默认 3；填 0 关闭改约',
      orderRescheduleDeadlineHours: '原时段开始前多少小时截止改约，默认 2；填 0 表示原时段开始前均可改',
      returnRestockEnabled: '开启后，退货退款在商家确认收货时按退回数量回补商品库存；默认关闭（不回补）',
      proxyCrossShopEnabled: '开启后，代客下单可选择同体系的其它门店履约，订单按履约门店价格计价（店员不可改价），订单完成后按下方三方比例分成',
      proxyHallEnabled: '开启后（需同时开启跨店履约），代客下单可选择「接单大厅」方式：订单进待接单池，由同体系门店抢单/派单履约；大厅单按下单店价格计价',
      proxyHallTimeoutMinutes: '接单大厅订单的接单时限（分钟），超时无人接单按下方兜底策略处置',
      proxyHallFallback: '开启 = 超时自动改派下单店自履约；关闭 = 超时后继续留在大厅等待接单',
      proxyPlatformRate: '三方合计不得超过 100%；比例在下单时快照，改比例只影响新订单',
      proxyShopRate: '代客下单店铺在订单完成结算时的分成比例',
      proxyFulfillRate: '履约门店分成比例（保底：未分配残值与舍入差归履约门店）',
    },
    renderers: {
      afterSalesReasonList: (context) => (
        <AfterSalesReasonField
          value={context.value}
          onChange={(next) => context.update('afterSalesReasonList', next)}
        />
      ),
    },
    validate: (values) => {
      // 代客跨店三方分成：任一比例非法或合计 >100% 拒绝保存（后端同口径强校验）
      const rateKeys = ['proxyPlatformRate', 'proxyShopRate', 'proxyFulfillRate'];
      if (rateKeys.some((k) => values[k] !== undefined && values[k] !== null && values[k] !== '')) {
        if (rateKeys.some(k => values[k] == null || values[k] === '')) {
          return '请填写三方分成比例，不参与分成请填 0';
        }
        const rates = rateKeys.map((k) => Number(values[k]));
        if (rates.some((r) => !Number.isFinite(r) || r < 0 || r > 100)) {
          return '代客下单跨店分成比例须在 0~100 之间';
        }
        if (rates.reduce((a, b) => a + b, 0) > 100) {
          return '代客下单跨店分成比例合计不能超过 100%';
        }
      }
      if (Number(values.afterSalesReasonEnabled) !== 1) return null;
      if (!Array.isArray(values.afterSalesReasonList) || values.afterSalesReasonList.length === 0) {
        return '开启售后原因功能后，请至少添加一项原因';
      }
      return null;
    },
  },
  kefuSetting: { title: '客服设置', getApi: '/setting/config/kefuSettings', saveApi: '/setting/config/saveKefu' },
  globalSetting: {
    title: '全局设置',
    getApi: '/setting/config/globalSettings',
    saveApi: '/setting/config/saveGlobal',
    // SEO 相关字段（SEO设置/链接设置两区）已归拢到「设置 → SEO → SEO设置」
    // (seoSettings, 与本页共用 globalSettings 接口)：严格分区后本页不再展示
    // 它们，保存仍回写接口全量值，未展示字段不丢失。
    sectionsOnly: true,
    controls: {
      navTheme: 'segmented',
      primaryColor: 'color',
      layout: 'segmented',
      adminBgTranslucent: 'radio',
      versionInfoHidden: 'radio',
      storageType: 'options',
      // 以下 3 项旧版是 radio，此前未登记 controls/options，静默退化成了文本框
      materialUploadNameType: 'radio',
      selectSearchType: 'radio',
      langType: 'radio',
    },
    options: {
      navTheme: [
        { label: '浅色', value: 'light' },
        { label: '深色', value: 'dark' },
      ],
      primaryColor: Object.entries(primaryColors).map(([value, { label, primary }]) => ({
        label, value, color: primary,
      })),
      layout: [
        { label: '默认', value: 'default' },
        { label: '顶部菜单', value: 'top' },
        { label: '混合菜单', value: 'mix' },
      ],
      storageType: [
        { label: '本地存储', value: 0 },
        { label: '阿里云 OSS', value: 1 },
        { label: '腾讯云 COS', value: 2 },
        { label: '七牛云 KODO', value: 3 },
        { label: 'AWS S3', value: 4 },
      ],
      materialUploadNameType: [
        { label: '系统随机命名', value: 0 },
        { label: '保留原素材名', value: 1 },
      ],
      selectSearchType: [
        { label: 'Elasticsearch（推荐）', value: 'es' },
        { label: 'MySQL（降级模式）', value: 'mysql' },
      ],
      langType: [
        { label: '火山翻译', value: 1 },
        { label: '阿里云百炼', value: 2 },
      ],
    },
    labels: {
      langType: '接口翻译',
    },
    hiddenFields: ['storageSaveFullPath'],
    fieldHelp: {
      adminBgTranslucent: '开启后后台整页为渐变背景层，顶栏透明、侧栏半透明白渐变，内容卡保持纯白；深色外观下自动不生效。关闭为现行淡蓝灰渐变。',
      storageType: '开启云存储后，图片会直接通过接口上传至指定云存储，不会再保存在本地。',
      storageLocalUrl: '参考格式： https://oss.***.com/ ，域名结尾必须带斜杠 /',
      storageOssUrl: '参考格式： https://oss.***.com/ ，域名结尾必须带斜杠 /',
      storageCosUrl: '参考格式： https://oss.***.com/ ，域名结尾必须带斜杠 /',
      storageQiniuUrl: '参考格式： https://oss.***.com/ ，域名结尾必须带斜杠 /',
      storageS3Url: '参考格式： https://oss.***.com/ ，Bucket URL 结尾必须带斜杠 /',
      storageOssAccessKeyId: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 AccessKeyId',
      storageOssAccessKeySecret: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 AccessKeySecret',
      storageCosSecretId: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 SecretId',
      storageCosSecretKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 KeySecret',
      storageQiniuAccessKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 AccessKey',
      storageQiniuSecretKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 SecretKey',
      storageS3AccessKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 Access key ID',
      storageS3SecretKey: '编辑完成后，点击下方提交按钮确认修改，请确保填写正确的 Secret access key',
      selectSearchType: '选择 Elasticsearch 后，点击「同步到搜索引擎」将一次性把所有商品数据同步到搜索引擎，异步执行预计需要几分钟，请勿重复点击。',
    },
    renderers: {
      defaultCountry: (context) => <CountrySelectField {...context} />,
      shopDefaultRegions: (context) => <ShopRegionCascaderField {...context} />,
    },
    rules: {
      storageLocalUrl: { visibleWhen: { field: 'storageType', equals: 0 } },
      storageOssUrl: { visibleWhen: { field: 'storageType', equals: 1 } },
      storageOssAccessKeyId: { visibleWhen: { field: 'storageType', equals: 1 } },
      storageOssAccessKeySecret: { visibleWhen: { field: 'storageType', equals: 1 } },
      storageOssBucket: { visibleWhen: { field: 'storageType', equals: 1 } },
      storageOssRegion: { visibleWhen: { field: 'storageType', equals: 1 } },
      storageCosUrl: { visibleWhen: { field: 'storageType', equals: 2 } },
      storageCosSecretId: { visibleWhen: { field: 'storageType', equals: 2 } },
      storageCosSecretKey: { visibleWhen: { field: 'storageType', equals: 2 } },
      storageCosBucket: { visibleWhen: { field: 'storageType', equals: 2 } },
      storageCosRegion: { visibleWhen: { field: 'storageType', equals: 2 } },
      storageQiniuUrl: { visibleWhen: { field: 'storageType', equals: 3 } },
      storageQiniuAccessKey: { visibleWhen: { field: 'storageType', equals: 3 } },
      storageQiniuSecretKey: { visibleWhen: { field: 'storageType', equals: 3 } },
      storageQiniuBucket: { visibleWhen: { field: 'storageType', equals: 3 } },
      storageQiniuRegion: { visibleWhen: { field: 'storageType', equals: 3 } },
      storageS3Url: { visibleWhen: { field: 'storageType', equals: 4 } },
      storageS3AccessKey: { visibleWhen: { field: 'storageType', equals: 4 } },
      storageS3SecretKey: { visibleWhen: { field: 'storageType', equals: 4 } },
      storageS3Bucket: { visibleWhen: { field: 'storageType', equals: 4 } },
      storageS3Region: { visibleWhen: { field: 'storageType', equals: 4 } },
      storageS3Endpoint: { visibleWhen: { field: 'storageType', equals: 4 } },
    },
  },
  // SEO 设置（我方新增二级菜单「SEO」归拢）：与 globalSetting 共用
  // globalSettings/saveGlobal 接口与同一份配置数据，仅按主题拆页展示；
  // sectionsOnly 保证本页只显示 SEO设置/链接设置两区，保存回写全量值。
  seoSettings: {
    title: 'SEO设置',
    getApi: '/setting/config/globalSettings',
    saveApi: '/setting/config/saveGlobal',
    sectionsOnly: true,
    controls: {
      seoCategoryEnable: 'radio',
      seoProductEnable: 'radio',
    },
    options: {
      seoCategoryEnable: [
        { label: '基础链接', value: 0 },
        { label: 'SEO链接', value: 1 },
      ],
      seoProductEnable: [
        { label: '基础链接', value: 0 },
        { label: 'SEO链接', value: 1 },
      ],
    },
    labels: {
      seoCategoryEnable: '商品类目链接使用',
      seoProductEnable: '商品链接使用',
    },
    fieldHelp: {
      seoCategoryEnable: '链接格式：域名/category/分类1/分类2；「批量更新商品类目链接」仅更新 SEO 链接为空的类目。',
      seoProductEnable: '链接格式：域名/product/分类1/分类2/商品英文名称.[sn]；「批量更新商品链接」仅更新 SEO 链接为空的商品。',
    },
  },
  loginSetting: {
    title: '登录设置',
    getApi: '/setting/config/loginSettings',
    saveApi: '/setting/config/saveLogin',
    controls: {
      openMobileRegister: 'switch',
      openMobileLogin: 'switch',
      openEmailRegister: 'switch',
      openEmailLogin: 'switch',
      openUsernameRegister: 'switch',
      openUsernameLogin: 'switch',
      isOpenMobileAreaCode: 'switch',
      openWechatOauth: 'switch',
      openWechatPcLogin: 'switch',
      wechatRegisterBindPhone: 'switch',
      openWechatRegister: 'switch',
      wechatShareNeedLogin: 'switch',
      wechatH5MobileLogin: 'switch',
      wechatH5PasswordLogin: 'switch',
      facebookLoginOn: 'switch',
      googleLoginOn: 'switch',
      twitterLoginOn: 'switch',
      appleLoginOn: 'switch',
      microsoftLoginOn: 'switch',
      tiktokLoginOn: 'switch',
      amazonLoginOn: 'switch',
      paypalLoginOn: 'switch',
      instagramLoginOn: 'switch',
      paypalLoginSandbox: 'switch',
    },
    rules: {
      openWechatPcLogin: {
        disabledWhen: { field: 'openWechatOauth', equals: 0 },
      },
      wechatRegisterBindPhone: {
        disabledWhen: {
          any: [
            { field: 'openWechatOauth', equals: 0 },
            { field: 'openWechatPcLogin', equals: 0 },
          ],
        },
      },
      openWechatRegister: {
        disabledWhen: { field: 'openWechatOauth', equals: 0 },
      },
      facebookClientId: { visibleWhen: { field: 'facebookLoginOn', equals: 1 } },
      facebookClientSecret: { visibleWhen: { field: 'facebookLoginOn', equals: 1 } },
      googleClientId: { visibleWhen: { field: 'googleLoginOn', equals: 1 } },
      googleClientSecret: { visibleWhen: { field: 'googleLoginOn', equals: 1 } },
      twitterClientId: { visibleWhen: { field: 'twitterLoginOn', equals: 1 } },
      twitterClientSecret: { visibleWhen: { field: 'twitterLoginOn', equals: 1 } },
      appleClientId: { visibleWhen: { field: 'appleLoginOn', equals: 1 } },
      appleTeamId: { visibleWhen: { field: 'appleLoginOn', equals: 1 } },
      appleKeyId: { visibleWhen: { field: 'appleLoginOn', equals: 1 } },
      applePrivateKey: { visibleWhen: { field: 'appleLoginOn', equals: 1 } },
      appleRedirectUri: { visibleWhen: { field: 'appleLoginOn', equals: 1 } },
      microsoftClientId: { visibleWhen: { field: 'microsoftLoginOn', equals: 1 } },
      microsoftClientSecret: { visibleWhen: { field: 'microsoftLoginOn', equals: 1 } },
      microsoftTenantId: { visibleWhen: { field: 'microsoftLoginOn', equals: 1 } },
      tiktokClientKey: { visibleWhen: { field: 'tiktokLoginOn', equals: 1 } },
      tiktokClientSecret: { visibleWhen: { field: 'tiktokLoginOn', equals: 1 } },
      amazonClientId: { visibleWhen: { field: 'amazonLoginOn', equals: 1 } },
      amazonClientSecret: { visibleWhen: { field: 'amazonLoginOn', equals: 1 } },
      paypalLoginClientId: { visibleWhen: { field: 'paypalLoginOn', equals: 1 } },
      paypalLoginClientSecret: { visibleWhen: { field: 'paypalLoginOn', equals: 1 } },
      paypalLoginSandbox: { visibleWhen: { field: 'paypalLoginOn', equals: 1 } },
      instagramClientId: { visibleWhen: { field: 'instagramLoginOn', equals: 1 } },
      instagramClientSecret: { visibleWhen: { field: 'instagramLoginOn', equals: 1 } },
    },
    fieldGroups: [
      {
        title: '公众号授权配置',
        description: '配置微信公众号授权登录所需的 AppID、密钥与服务器校验信息。',
        tag: '微信',
        icon: '微',
        fields: ['wechatAppId', 'wechatAppSecret', 'wechatServerToken', 'wechatServerSecret'],
        visibleWhen: { field: 'openWechatOauth', equals: 1 },
      },
    ],
  },
  storeAmapSetting: { title: '地图设置', getApi: '/setting/config/mapSettings', saveApi: '/setting/config/saveMapSettings' },
  afterSalesServiceManage: afterSalesNotePage,
  afterSalesTemplateManage: afterSalesNotePage,
  personalizedManage: { title: '个性化设置', getApi: '/setting/config/getPersonalizedSetting', saveApi: '/setting/config/savePersonalizedSetting' },
};

Object.entries(configPages).forEach(([key, page]) => {
  page.sections = configSections[key];
  page.fieldHelp = { ...configHelp[key], ...page.fieldHelp };
  page.actions = configActions[key];
});

const knownPages = new Set(['productActivityNotes', 'dashboard', 'pcDecorateEditor', 'imWorkbench', 'kefuH5', 'mobileDecorateEditor', 'h5DecorateEditor', 'shopGroupManage', 'shopTipManage', 'offlinePaymentClaimManage', 'imageSearchManage', 'vendorAccountManage', 'vendorFundsManage', 'vendorFinancialLogManage', 'products', 'brandManage', 'categoryManage', 'productGroupManage', 'productServicesManage', 'commentManage', 'productAttributesTplManage', 'friendLinksManage', 'regionManage', 'logisticsCompanyManage', 'appVersionManage', 'clientReleaseManage', 'systemUpdate', 'adminLogManage', 'adminUserManage', 'adminRoleManage', 'serviceAgreement', 'privacyAgreement', 'afterSaleService', 'accountManage', 'taxRateManage', 'shippingTypeManage', 'logisticsManage', 'logisticsCompanyConfigManage', 'payLogManage', 'refundLogManage', 'userBalanceLogManage', 'staffFundWalletLogManage', 'buyerShowManage', 'integralLogManage', 'refundApplyManage', 'userWithdrawApplyManage', 'userRechargeOrderManage', 'userInvoiceManage', 'orderInvoiceManage', 'depositRuleManage', 'depositPayeeAccountManage', 'depositAccountManage', 'depositPaymentAuditManage', 'depositLogManage', 'categoryFeeRuleManage', 'merchantApplicationManage', 'subMerchantManage', 'profitSharingSettlementManage', 'statementDownload', 'pos0', 'posOrderSetting', 'posCashierDeviceList', 'posReceiptPrint', 'posCashierList', 'baseBasicManage', 'baseProductManage', 'baseShoppingManage', 'baseOrderManage', 'afterSalesTemplateManage', 'kefuSetting', 'globalSetting', 'seoSettings', 'seoTdkManage', 'loginSetting', 'storeAmapSetting', 'personalizedManage', 'baseNoticeManage', 'paymentSetting', 'withdrawalSettingManage', 'profitsharingSettingManage', 'depositSettingManage', 'priceDisplaySettings', 'paidCancelRefundSettings', 'giftOrderSettings', 'buyStyleSettings', 'systemMode', 'platformMode', 'orgOverview', 'hubLinks', 'hubPairing', 'myLinks', 'hubMembers', 'hubOrders', 'hubSso', 'hubConfig', 'hubXOrders', 'hubWallet', 'hubSettlement', 'hubCredentials', 'hubAggregation', 'feedKeyManage', 'upstreamSourceManage', 'fulfillmentTemplateManage', 'federationSettings', 'siteClone', 'fontSettings', 'shopSettingsManage', 'adminMerchantSettingsManage', 'deliveryFundSettingsManage', 'serverFundSettingsManage', 'deliverManage', 'aftersalesManage', 'orderExportManage', 'exchangeOrderManage', 'cycleBuyManage', 'proxyShoppingManage', 'proxyHallManage', 'grabHallManage', 'couponManage', 'rechargeSettingManage', 'rechargeGiftRecordManage', 'marketingDistributionManage', 'pointsExchangeManage', 'productGiftManage', 'seckillManage', 'auctionItemManage', 'auctionSessionManage', 'auctionDepositManage', 'auctionBreachManage', 'auctionSettings', 'limitdiscountManage', 'fullReductionManage', 'grouponPromotionManage', 'inventoryQueryManage', 'productInventoryLogManage', 'inventoryAdjustmentManage', 'inventoryGoodsArePutIntoStorageManage', 'inventoryGoodsArePutOutOfStorageManage', 'storeInventoryTransferManage', 'enquiryManage', 'stockWarningManage', 'productBatchExportManage', 'productBatchAddManage', 'productBatchEditManage', 'storeInventoryCalendarManage', 'memberTagManage', 'feedbackManage', 'messageLogManage', 'levelManageManage', 'shopMemberSettingManage', 'shopMemberCustomerManage', 'userCertificationManage', 'userAuthenticationManage', 'userLevelProManage', 'articleCategoryManage', 'kefuManageList', 'kefuAccessSetting', 'kefuQuickReply', 'kefuAccountInfo', 'aiKnowledgeList', 'wechatLive', 'wechatLiveProduct', 'videoNumber', 'baseReceiptManage', 'authorityManage', 'materialCenter', 'termOrderManage', 'termPayManage', 'termMemberManage', 'shopManage', 'shopLabelManage', 'shopMiniProgramManage', 'applyManage', 'adminMerchantManage', 'investmentManage', 'vendorListManage', 'vendorProductManage', 'vendorOrderManage', 'vendorSettingManage', 'storeSettingsManage', 'storeTipManage', 'storeAreaManage', 'storeListManage', 'storeSelfPackListManage', 'deliverymanList', 'servicemanList', 'staffApplyManage', 'deliveryOrderManage', 'statementDetails', 'shopWithdrawApplyManage', 'vendorWithdrawApplyManage', 'vendorStatementDownload', 'vendorWithdrawApplySummary', 'deliveryStaffWithdrawManage', 'serverStaffWithdrawManage', 'wholesalerManage', 'wholesalerGradeManage', 'wholesaleSettingManage', 'wholesaleProductManage', 'wholesaleSummaryManage', 'storePickupSettingManage', 'storeAppointmentTplManage', 'storeEntryRuleSetting', 'wechatLiveMiniAppSetting', 'shippingTplManage', 'messageTypeManage', 'consumerRanking', 'saleTargets', 'statisticsGoods', 'statisticsUser', 'newMembers', 'statisticsAccess', 'statisticsOrder', 'statisticsSale', 'salesman0', 'overviewManage', 'AnalysisTableManage', 'analysisTable', 'RankingTableManage', 'rankingTable', 'subgroupManage', 'subgroup', 'salesmanNoticeManage', 'salesmanNotice', 'materialCategoryManage', 'materialCategory', 'materialManage', 'material', 'salesmanDetailedManage', 'salesmanDetailed', 'customerTransactionsManage', 'customerTransactions', 'performanceSettlementSettingManage', 'performanceSettlementSetting', 'performanceSettlementManage', 'performanceSettlement', 'promoteModeManage', 'promoteMode', 'salesmanProductManage', 'salesmanProduct', 'promoterManage', 'promoter', 'salesmanShopManage', 'languagesList', 'currencyManagement', 'translationContent', 'verbalAssociation', 'areaCode', 'aiImageSetting', 'intraCityDeliveryManage', 'intraCityDelivery', 'homeServiceManage', 'homeService', 'premiumMemberManage', 'premiumMember', 'premiumMemberRightManage', 'premiumMemberRight', 'supplierManage', 'supplierCategoryManage', 'supplierProductManage', 'purchaseSettingManage', 'purchaseOrderManage', 'purchaseInboundManage', 'purchaseReturnManage', 'purchaseReconciliationManage', 'analysisTableManage', 'rankingTableManage', 'languagesListManage', 'aiImageSettingManage', 'translationContentManage', 'currencyManagementManage', 'areaCodeManage', 'verbalAssociationManage', 'selfVendorManage', 'selfVendorCategoryManage', 'selfVendorProductManage', 'purchaseReceiptManage', 'accountPanelManage', 'distributionCommissionManage', 'shopWithdrawApplySummary', 'vendorStatementDetails', 'shopAccountManage', 'shopFundsManage', 'financialLogManage', 'licensed', 'copyright', 'aiAssistantManage', 'aiAssistant', 'aiChannels', 'aiUsage', 'aiGuideSettings', 'opsCodeSettings', 'seoCheckManage', 'aiMcpManage', 'aiMcpSettings', 'aiMcpApprovals', 'aiMcpLogs', 'customerBlacklistManage', 'kitchenBoard', 'riderTrackManage', 'storeMapManage', 'platformAnnouncement', 'takeoutManage', 'storeWorkbench', 'accountSecuritySettings', 'vendorPurchaseOrderManage', 'vendorPurchaseReconciliationManage', 'vendorPurchaseReturnManage', 'delayedTaskManage', 'productAuditManage','productOverviewManage','liveManage','aiKefuSetting','aiReceptionRecord','aiFeatures','aiSafety','invoiceSettingManage', 'logisticsApiLogManage', 'userCashLogManage', 'vendorSettlementManage', 'invoiceCorrectionManage', 'invoiceSubjectManage', 'mailTemplateManage', 'printLogManage', 'pushLogManage', 'dashboardManage', 'balanceManage', 'withdrawManage', 'accountListManage', 'shopDepositManage', 'vendorDepositManage', 'merchantApplyManage', 'shopProductCategoryManage', 'vendorInfoManage', 'vendorEmployeeManage', 'vendorProductStockManage', 'vendorStockLogManage', 'printDesignerManage', 'adPromotionManage', 'adCampaignManage', 'adSettingsManage', 'EmployeeManagement', 'vendorUserManage', 'bindShopManager', 'ShopTeamManage', 'ShopInfoManage', 'EmployeeLogManagement', 'mobileShopDecorate', 'staffFundWalletManage', 'wechatMenu', 'wechatKeywordReply', 'wechatAutoReply', 'voiceBroadcastManage', 'promotion0', 'promotion2', 'promotionStyleManage', 'rewardGiftManage', 'signInSettingManage', 'eCardManage', 'giftCardManage', 'lotteryManage', 'decorate0', 'mobileDecorateManage', 'mobileSplashAdManage', 'mobileSplashAdManage2', 'mobileuserUserOverseasManage', 'mobileSearchStyleManage', 'mobileNavManage', 'classifyManage', 'mobileUserManage', 'mobileCatNavManage', 'pcDecorateManage', 'pcNavigationManage', 'pcCatFloorManage', 'pcDecorateCustomManage', 'pcProductStyleManage', 'pcSearchStyleManage', 'pcSearchDecorateManage', 'pcLoginDecorateManage', 'customerService0', 'kefuHistoryList', 'afterSalesServiceManage', 'orders', 'members', 'content', 'decorate', 'decorate1', 'decorate2', 'pcDecorate', 'pcDecorateEdit', 'pcCustomPage']);

if (new URLSearchParams(window.location.search).get('demo') === '1') {
  enterDemo();
}

function normalizePageKey(key: string | null): PageKey {
  if (!key) return 'dashboard';
  const aliasMap: Record<string, string> = {
    aiServiceManage: 'aiChannels',
    aiSetting: 'aiChannels',
    decorate: 'decorate0',
    decorate0: 'decorate0',
    decorate1: 'mobileDecorateManage',
    mobileDecorate: 'mobileDecorateManage',
    mobileDecorateEdit: 'mobileDecorateManage',
    decorate2: 'pcDecorateManage',
    pcDecorate: 'pcDecorateManage',
    pcDecorateManage: 'pcDecorateManage',
    pcDecorateEdit: 'pcDecorateManage',
    pcDecorateOtherManage: 'pcLoginDecorateManage',
    pcCustomPage: 'pcDecorateCustomManage',
    pcCustomPageDecorateEdit: 'pcDecorateCustomManage',
    mobileShopDecorate: 'mobileDecorateManage',
    // 门店工作台 / 账号安全设置：页面组件与菜单（账号安全菜单待补登）先行接通；
    // pageTitles 尚无这两键，先在此自映射绕过标题门回落，pageTitles 补登后本行可删。
    storeWorkbench: 'storeWorkbench',
    accountSecuritySettings: 'accountSecuritySettings',
    // FIX2-B 供应商采购三页：菜单在 selfServiceMenu、pageTitles 尚无此三键，
    // 先在此自映射绕过标题门回落（同上先例），pageTitles 补登后本三行可删。
    vendorPurchaseOrderManage: 'vendorPurchaseOrderManage',
    vendorPurchaseReconciliationManage: 'vendorPurchaseReconciliationManage',
    vendorPurchaseReturnManage: 'vendorPurchaseReturnManage',
  };
  if (aliasMap[key]) return aliasMap[key];
  return pageTitles[key] ? key : 'dashboard';
}

function initialPage(): string {
  const urlParams = new URLSearchParams(window.location.search);
  const pageParam = urlParams.get('page');
  if (pageParam === 'pcDecorateEditor' || pageParam === 'mobileDecorateEditor' || pageParam === 'h5DecorateEditor' || pageParam === 'imWorkbench' || pageParam === 'kefuH5') {
    return pageParam;
  }
  if (pageParam) {
    return normalizePageKey(pageParam);
  }
  const pathname = window.location.pathname;
  if (pathname.includes('/decorate/pc')) {
    return 'pcDecorateManage';
  }
  if (pathname.includes('/decorate/index')) {
    return 'mobileDecorateManage';
  }
  return 'dashboard';
}

/**
 * 简版移动装修编辑器下线跳转（2026-11-14；旧组件文件已于 2026-11-15 彻底删除）：
 * 旧简版编辑器只有 27 个模块 type 且全是通用占位预览（连 product/coupon/whiteBlank 都缺），
 * 已由新版 H5 装修编辑器（decorateEditorH5）全面替代。此组件把 ?page=mobileDecorateEditor 的
 * 全部查询参数（id / pageType / from 等）原样透传到 ?page=h5DecorateEditor，避免旧书签、
 * DecorateMobilePages 的默认 editPage 链接落到残缺编辑器。
 */
function MobileDecorateEditorRedirect() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    params.set('page', 'h5DecorateEditor');
    window.location.replace(`${window.location.origin}/admin/?${params.toString()}`);
  }, []);
  // 不渲染任何中转提示（2026-11-18 用户裁示）：此前会闪现「旧版移动装修编辑器
  // 已下线，正在跳转…」整页文字、误导用户以为进错了页面；现静默直达新版编辑器。
  return null;
}


/** 懒加载页面 chunk 加载中的轻量占位（与后台浅灰背景一致，不引入额外依赖）。 */
function PageLoadingFallback() {
  // 2026-12-09：由一行裸字「加载中…」改为内容区骨架屏（标题条 + 工具行 +
  // 列表行灰块，样式在 styles.css 的 .page-skeleton），切页时布局壳不塌陷。
  return (
    <div className="page-skeleton" aria-hidden="true">
      <div className="page-skeleton__bar page-skeleton__bar--title" />
      <div className="page-skeleton__bar page-skeleton__bar--toolbar" />
      <div className="page-skeleton__row" />
      <div className="page-skeleton__row" />
      <div className="page-skeleton__row" />
      <div className="page-skeleton__row page-skeleton__row--short" />
    </div>
  );
}

export default function App() {
  const [session, setSession] = useState<'checking' | 'authenticated' | 'anonymous' | 'error'>(() =>
    isDemo() ? 'authenticated' : getToken() ? 'checking' : 'anonymous',
  );
  const authed = session === 'authenticated';

  useEffect(() => {
    if (session !== 'checking') return;
    const token = getToken();
    if (!token) {
      setSession('anonymous');
      return;
    }
    let active = true;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15000);
    verifyAdminSession(token, controller.signal)
      .then((valid) => {
        if (!active) return;
        // 其他标签页可能刚切换账号，旧响应不能放行或清除新会话。
        if (token !== getToken()) {
          window.location.reload();
          return;
        }
        if (!valid) clearToken();
        setSession(valid ? 'authenticated' : 'anonymous');
      })
      .catch(() => {
        if (active) setSession('error');
      })
      .finally(() => window.clearTimeout(timeout));
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [session]);
  const [page, setPage] = useState<string>(initialPage);
  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get('page') === 'pcDecorateOtherManage') {
      url.searchParams.set('page', normalizePageKey('pcDecorateOtherManage'));
      window.history.replaceState(window.history.state, '', url);
    }
  }, []);
  // 全局配置三层先行（2026-12-09 入口复刻条目 5）：首帧状态直接由
  // 「内置默认值 + localStorage 上次真值」同步合成（getGlobalSettingsSnapshot），
  // 渲染不等接口；下方 effect 的接口结果回来后经 applyGlobalSettings 异步
  // 合并覆盖。对齐原版 tigshop config store 的默认值 + persist 重水合形态。
  const [appearance, setAppearance] = useState<AppearanceSettings>(() => {
    const snapshot = getGlobalSettingsSnapshot();
    return {
      navTheme: (snapshot.navTheme as string) || 'light',
      primaryColor: (snapshot.primaryColor as string) || 'blue',
      layout: normalizeLayout(snapshot.layout as string),
      adminLightLogo: (snapshot.adminLightLogo as string) || '',
      adminBgTranslucent: Number(snapshot.adminBgTranslucent) === 1 ? 1 : 0,
    };
  });
  const [mallSettings, setMallSettings] = useState<MallSettings | null>(
    () => getGlobalSettingsSnapshot() as MallSettings,
  );

  const applyAndStore = (values: AppearanceSettings) => {
    const next = {
      navTheme: values.navTheme || 'light',
      primaryColor: values.primaryColor || 'blue',
      layout: normalizeLayout(values.layout),
      adminLightLogo: values.adminLightLogo || '',
      adminBgTranslucent: Number(values.adminBgTranslucent) === 1 ? 1 : 0,
    };
    setAppearance(next);
    applyAppearance(next);
    saveAppearance(next);
  };

  const applyGlobalSettings = (values: Record<string, unknown>) => {
    // 接口合并回写：整份配置合并进 localStorage 层（第三层），下次首帧即真值；
    // 设置页保存成功也走这里（onSaved），保存闭环由此与外观缓存一并完成。
    saveGlobalSettingsCache(values);
    applyAndStore(values as unknown as AppearanceSettings);
    setMallSettings(values as MallSettings);
    cacheMallSettings(values as MallSettings);
  };

  useEffect(() => {
    if (!authed) return;
    apiGet<Record<string, unknown>>('/setting/config/globalSettings')
      .then((result) => applyGlobalSettings(result || {}))
      // 接口失败时保持本地先行值（默认值 + localStorage），不再像旧版那样
      // applyAppearance({}) 把已重水合的外观打回出厂默认。
      .catch(() => undefined);
  }, [authed]);

  // 网站字体：登录后拉取字体配置并应用后台字体（失败时保持系统默认字体）
  useEffect(() => {
    if (!authed) return;
    apiGet<FontSettingsConfig>('/setting/config/fontSettings')
      .then((result) => {
        if (result && typeof result === 'object') applyAdminFont(result);
      })
      .catch(() => undefined);
  }, [authed]);

  const pageRef = useRef(page);
  pageRef.current = page;
  const navSeqRef = useRef(0);

  // 导航提交：页面状态与 URL（?page= 及 admin-navigate 携带的参数）在同一
  // 时刻落定，不出现「URL 先变、页面没变」的中间态。startTransition 让
  // React 在新页树就绪前保留当前页面，与 changePage 的先加载后提交配合。
  const commitPage = (target: PageKey, params?: Record<string, string>) => {
    startTransition(() => setPage(target));
    const url = new URL(window.location.href);
    if (params) {
      Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
    }
    url.searchParams.set('page', target);
    // 顺手清掉 URL 里遗留的 hash 残留（如旧版页内锚点 #payment-channel-*），
    // 它在 SPA 内没有任何消费者，只会误导排查与分享链接。
    url.hash = '';
    window.history.replaceState(null, '', url);
  };

  // 导航提交语义（2026-12-09 切页流畅度第二包 A 项，学原版 tigshop 的
  // Vue Router 机制）：点击后先触发目标页 chunk 加载，就绪后再提交切换，
  // 等待期旧页面原样停留，不再整块换成骨架屏闪烁。超过 600ms 仍未就绪
  // 则先提交切换、走 Suspense 骨架屏兜底；加载失败同样提交，交给页面
  // 本身的加载/错误路径，不把用户卡在旧页。连点多个页面只认最后一次。
  const changePage = (next: PageKey, params?: Record<string, string>) => {
    const target = normalizePageKey(next);
    const seq = ++navSeqRef.current;
    const loader = PAGE_CHUNK_LOADERS[target];
    // 无独立 chunk 的本地组件页、或目标就是当前页：直接提交。
    if (!loader || target === pageRef.current) {
      commitPage(target, params);
      return;
    }
    let settled = false;
    let timer = 0;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      if (navSeqRef.current === seq) commitPage(target, params);
    };
    timer = window.setTimeout(finish, 600);
    loader().then(finish, finish);
  };

  // 装修专用 iconfont 按需注入（2026-12-10 首屏治理）：iconfont-pc /
  // ico-decorate 两份已移出 index.html 预加载，首次进入装修相关路由（含
  // 冷启动直达装修页）时才加载，见 src/decorateIconfont.ts。
  useEffect(() => {
    if (authed) ensureDecorateIconfonts(page);
  }, [authed, page]);

  // 跨页跳转事件（列表页携带筛选参数跳转，如库存预警 → 商品列表）
  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<{ page: string; params?: Record<string, string> }>).detail;
      if (!detail?.page) return;
      // 携带参数随导航提交一并落 URL（见 commitPage），不再提前改 URL。
      changePage(detail.page, detail.params);
    };
    window.addEventListener('admin-navigate', handler);
    return () => window.removeEventListener('admin-navigate', handler);
  }, []);

  if (session === 'checking' || session === 'error') {
    return (
      <div role="status" style={{ minHeight: '100vh', display: 'grid', placeContent: 'center', gap: 16, textAlign: 'center' }}>
        {session === 'checking' ? <Spin aria-label="正在验证登录状态" /> : (
          <>
            <span>暂时无法验证登录状态，请稍后重试。</span>
            <Button onClick={() => setSession('checking')}>重试</Button>
          </>
        )}
      </div>
    );
  }

  if (!authed) {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <Login onSuccess={() => setSession('authenticated')} />
      </Suspense>
    );
  }

  // 客服工作台：独立全屏页（对齐旧版 /im/index 专属布局，菜单新标签打开）
  if (page === 'imWorkbench') {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <KefuWorkbenchStandalone />
      </Suspense>
    );
  }

  // 客服工作台 H5 移动端（帖 477700）：独立全屏页，手机浏览器登录后直接接待，
  // 与 PC 版共用 root/im 接口与客服账号权限，不另造消息通道。
  if (page === 'kefuH5') {
    return (
      <Suspense fallback={<PageLoadingFallback />}>
        <KefuH5Workbench />
      </Suspense>
    );
  }

  // H5 装修编辑器（NutUI-React 重构版）：独立全屏页
  if (page === 'h5DecorateEditor') {
    const h5EditorId = Number(new URLSearchParams(window.location.search).get('id') || 0);
    const h5PageType = Number(new URLSearchParams(window.location.search).get('pageType') || 1);
    return (
      <Suspense fallback={<PageLoadingFallback />}>
      <H5DecorateEditor
        decorateId={h5EditorId}
        pageType={h5PageType}
        onExit={() => {
          window.location.href = `${window.location.origin}/admin/?page=mobileDecorateManage`;
        }}
      />
      </Suspense>
    );
  }

  // 移动装修编辑器（旧简版 MobileDecorateEditor 已下线）：统一跳转新版 H5 装修编辑器，
  // 查询参数（id/pageType/from）原样透传，旧链接/书签不失效。旧组件文件保留不删。
  if (page === 'mobileDecorateEditor') {
    return <MobileDecorateEditorRedirect />;
  }

  if (page === 'pcDecorateEditor') {
    const editorId = Number(new URLSearchParams(window.location.search).get('id') || 0);
    return (
      <Suspense fallback={<PageLoadingFallback />}>
      <PcDecorateEditor
        decorateId={editorId}
        onExit={() => {
          const from = new URLSearchParams(window.location.search).get('from') || 'pcDecorateManage';
          window.location.href = `${window.location.origin}/admin/?page=${from}`;
        }}
      />
      </Suspense>
    );
  }

  return (
    <AdminLayout
      layout="default"
      logo={appearance.adminLightLogo}
      mallUrl={resolveMallUrl(mallSettings)}
      page={page as PageKey}
      onPageChange={changePage}
      onLogout={() => {
        clearToken();
        setSession('anonymous');
      }}
    >
      <TwoFactorStepUpModal />
      <Suspense fallback={<PageLoadingFallback />}>
      {page === 'aiAssistantManage' && <AiAssistant />}
      {page === 'aiAssistant' && <AiAssistant />}
      {page === 'aiChannels' && <AiChannels />}
      {page === 'aiUsage' && <AiUsage />}
      {page === 'aiGuideSettings' && <AiGuideSettings />}
      {page === 'opsCodeSettings' && <OpsCodeSettings />}
      {page === 'seoCheckManage' && <SeoCheckPage />}
      {page === 'delayedTaskManage' && <DelayedTasks />}
      {page === 'productAuditManage' && <ProductAuditQueue />}
      {page === 'logisticsApiLogManage' && <LogisticsApiLogs />}
      {page === 'aiMcpManage' && <AiMcpSettings />}
      {page === 'aiMcpSettings' && <AiMcpSettings />}
      {page === 'aiMcpApprovals' && <AiMcpApprovals />}
      {page === 'aiMcpLogs' && <AiMcpLogs />}
      {page === 'dashboard' && <Dashboard onNavigate={changePage} />}
      {page === 'products' && <Products />}
      {page === 'brandManage' && <Brands />}
      {page === 'productGroupManage' && <ProductGroups />}
      {page === 'categoryManage' && <Categories />}
      {page === 'productServicesManage' && <ProductServices />}
      {page === 'commentManage' && <Comments />}
      {page === 'productAttributesTplManage' && <AttributesTemplates />}
      {page === 'friendLinksManage' && <FriendLinks />}
      {page === 'regionManage' && <Regions />}
      {page === 'logisticsCompanyManage' && <LogisticsCompanies />}
      {page === 'appVersionManage' && <AppVersion />}
      {page === 'systemUpdate' && <SystemUpdate />}
      {page === 'clientReleaseManage' && <ClientRelease onNavigate={changePage} />}
      {page === 'adminLogManage' && <AdminLogs />}
      {page === 'adminUserManage' && <AdminUsers />}
      {page === 'adminRoleManage' && <Roles />}
      {page === 'serviceAgreement' && (
        <AgreementPage code="termsOfService" title="服务协议" description="配置后台登录服务协议内容与启用状态。" />
      )}
      {page === 'privacyAgreement' && (
        <AgreementPage code="privacyPolicy" title="隐私政策" description="配置后台登录隐私政策内容与启用状态。" />
      )}
      {page === 'accountManage' && <AccountManage />}
      {page === 'taxRateManage' && <TaxRates />}
      {page === 'shippingTypeManage' && <ShippingTypes />}
      {page === 'logisticsManage' && <ShippingSettingsPage />}
      {page === 'logisticsCompanyConfigManage' && <LogisticsSettings />}
      {page === 'payLogManage' && <PayLogs />}
      {page === 'refundLogManage' && <RefundLogs />}
      {page === 'userBalanceLogManage' && <BalanceLogs />}
      {page === 'userCashLogManage' && <UserCashLogs />}
      {page === 'vendorSettlementManage' && <VendorSettlementStatements />}
      {page === 'staffFundWalletLogManage' && <StaffWalletLogs />}
      {page === 'buyerShowManage' && <BuyerShow />}
      {page === 'integralLogManage' && <IntegralLogs />}
      {page === 'refundApplyManage' && <RefundApplyList />}
      {page === 'userWithdrawApplyManage' && <WithdrawApplyList />}
      {page === 'userRechargeOrderManage' && <RechargeOrderList />}
      {page === 'userInvoiceManage' && <UserInvoiceList />}
      {page === 'orderInvoiceManage' && <OrderInvoiceList />}
      {page === 'invoiceCorrectionManage' && <InvoiceCorrectionList />}
      {page === 'invoiceSubjectManage' && <InvoiceSubjectList />}
      {page === 'mailTemplateManage' && <MailTemplateList />}
      {page === 'printLogManage' && <PrintLogList />}
      {page === 'pushLogManage' && <PushLogList />}
      {page === 'depositRuleManage' && <DepositRules />}
      {page === 'depositPayeeAccountManage' && <DepositAccounts />}
      {page === 'depositAccountManage' && <DepositQuery />}
      {page === 'depositPaymentAuditManage' && <DepositAudit />}
      {page === 'depositLogManage' && <DepositLogs />}
      {page === 'categoryFeeRuleManage' && <CategoryFeeRules />}
      {page === 'merchantApplicationManage' && <MerchantApplications />}
      {page === 'subMerchantManage' && <SubMerchants />}
      {page === 'profitSharingSettlementManage' && <ProfitSharing />}
      {page === 'statementDownload' && <StatementDownload />}
      {page === 'pos0' && <PosWorkbench onNavigate={changePage} />}
      {page === 'posCashierDeviceList' && <CashierDevices />}
      {page === 'posReceiptPrint' && <ReceiptPrintersPage />}
      {page === 'posCashierList' && <PosCashierList />}
      {page === 'paymentSetting' && <PaymentSettings />}
      {page === 'withdrawalSettingManage' && <WithdrawalSettings />}
      {page === 'profitsharingSettingManage' && <ProfitSharingSettings />}
      {page === 'depositSettingManage' && <DepositSettings />}
      {page === 'priceDisplaySettings' && <PriceDisplaySettings />}
      {page === 'paidCancelRefundSettings' && <PaidCancelRefundSettings />}
      {page === 'giftOrderSettings' && <GiftOrderSettings />}
      {page === 'kitchenBoard' && <KitchenBoard />}
      {page === 'buyStyleSettings' && <BuyStyleSettings />}
      {page === 'systemMode' && <SystemModeSettings />}
      {page === 'platformMode' && <PlatformModeSettings />}
      {page === 'federationSettings' && <FederationSettings />}
      {page === 'siteClone' && <SiteClone />}
      {page === 'takeoutManage' && <TakeoutManage />}
      {page === 'storeWorkbench' && <StoreWorkbench />}
      {page === 'accountSecuritySettings' && <AccountSecuritySettings />}
      {page === 'storeMapManage' && <StoreMapDistribution />}
      {page === 'platformAnnouncement' && <PlatformAnnouncements />}
      {page === 'orgOverview' && <OrgOverview />}
      {page === 'hubLinks' && <HubLinks />}
      {page === 'hubPairing' && <HubPairing />}
      {page === 'myLinks' && <MyLinks />}
      {page === 'hubCredentials' && <HubCredentials />}
      {page === 'hubAggregation' && <HubAggregation />}
      {page === 'hubMembers' && <HubMembers />}
      {page === 'hubOrders' && <HubOrders />}
      {page === 'hubSso' && <HubSso />}
      {page === 'hubConfig' && <HubConfig />}
      {page === 'hubXOrders' && <HubXOrders />}
      {page === 'hubWallet' && <HubWallet />}
      {page === 'hubSettlement' && <HubSettlement />}
      {page === 'feedKeyManage' && <FeedKeys />}
      {page === 'upstreamSourceManage' && <UpstreamSources />}
      {page === 'fulfillmentTemplateManage' && <FulfillmentTemplates />}
      {page === 'fontSettings' && <FontSettings />}
      {page === 'adSettingsManage' && <AdSettingsPage />}
      {page === 'adCampaignManage' && <AdCampaignManage />}
      {page === 'adPromotionManage' && <AdPromotionManage />}
      {page === 'shopSettingsManage' && <ShopSettings />}
      {page === 'storeSettingsManage' && <StoreSettings />}
      {page === 'storeTipManage' && <StoreTips />}
      {page === 'storeAreaManage' && <StoreAreas />}
      {page === 'storeListManage' && <StoreList />}
      {page === 'storeSelfPackListManage' && <SelfPackList />}
      {page === 'deliverymanList' && <DeliverymanList />}
      {page === 'servicemanList' && <ServicemanList />}
      {page === 'staffApplyManage' && <StaffApplyManage />}
      {page === 'deliveryOrderManage' && <DeliveryOrderManage />}
      {page === 'riderTrackManage' && <RiderTrackManage />}
      {(page === 'statementDetails' || page === 'vendorStatementDetails') && <StatementDetails source={page === 'vendorStatementDetails' ? 'vendor' : 'shop'} />}
      {page === 'accountPanelManage' && <AccountPanel />}
      {page === 'distributionCommissionManage' && <DistributionCommission />}
      {page === 'shopWithdrawApplySummary' && <ShopWithdrawApplySummary />}
      {page === 'staffFundWalletManage' && <StaffFundWallet />}
      {page === 'wechatMenu' && <WechatMenu />}
      {page === 'wechatKeywordReply' && <WechatKeywordReply />}
      {page === 'wechatAutoReply' && <WechatAutoReply />}
      {page === 'voiceBroadcastManage' && <VoiceBroadcast />}
      {page === 'promotion0' && <PromotionOverview />}
      {(page === 'promotion2' || page === 'promotionStyleManage') && <PromotionStyle />}
      {page === 'rewardGiftManage' && <RewardGift />}
      {page === 'signInSettingManage' && <SignInSetting />}
      {page === 'eCardManage' && <ECard />}
      {page === 'giftCardManage' && <GiftCards />}
      {page === 'lotteryManage' && <Lottery />}
      {(page === 'decorate0' || page === 'decorate') && <ThemeStyle />}
      {(page === 'mobileDecorateManage' || page === 'decorate1' || page === 'mobileDecorate') && <MobileDecoratePages />}
      {(page === 'mobileSplashAdManage' || page === 'mobileSplashAdManage2') && <MobileSplashAd />}
      {page === 'mobileuserUserOverseasManage' && <MobileUserOverseas />}
      {page === 'mobileSearchStyleManage' && <MobileSearchStyle />}
      {page === 'mobileNavManage' && <MobileNav />}
      {page === 'classifyManage' && <ClassifyDecorate />}
      {page === 'mobileUserManage' && <MobileUserDecorate />}
      {page === 'mobileCatNavManage' && <MobileCatNav />}
      {(page === 'pcDecorateManage' || page === 'decorate2' || page === 'pcDecorate' || page === 'pcDecorateEdit') && <PcDecorateHome />}
      {page === 'pcNavigationManage' && <PcNavigation />}
      {page === 'pcCatFloorManage' && <PcCatFloor />}
      {(page === 'pcDecorateCustomManage' || page === 'pcCustomPage') && <PcCustomPage />}
      {page === 'pcProductStyleManage' && <PcProductStyle />}
      {page === 'pcSearchStyleManage' && <PcSearchStyle />}
      {page === 'pcSearchDecorateManage' && <PcSearchDecorate />}
      {page === 'pcLoginDecorateManage' && <PcLoginDecorate />}
      {page === 'customerService0' && <KefuWorkbench />}
      {page === 'kefuHistoryList' && <KefuHistory />}
      {page === 'shopWithdrawApplyManage' && <ShopWithdrawApplies />}
      {page === 'vendorWithdrawApplyManage' && <VendorWithdrawApplies />}
      {page === 'vendorStatementDownload' && <VendorStatementDownload />}
      {page === 'vendorWithdrawApplySummary' && <VendorWithdrawSummary />}
      {page === 'deliveryStaffWithdrawManage' && <DeliveryStaffWithdraw />}
      {page === 'serverStaffWithdrawManage' && <ServerStaffWithdraw />}
      {page === 'wholesalerManage' && <Wholesalers />}
      {page === 'wholesalerGradeManage' && <WholesalerGrades />}
      {page === 'wholesaleSettingManage' && <WholesaleSetting />}
      {page === 'wholesaleProductManage' && <WholesaleProducts />}
      {page === 'wholesaleSummaryManage' && <WholesaleSummary />}
      {page === 'storePickupSettingManage' && <StorePickupSetting />}
      {page === 'storeAppointmentTplManage' && <StoreAppointmentTemplates />}
      {page === 'storeEntryRuleSetting' && <StoreEntryRuleSetting />}
      {page === 'wechatLiveMiniAppSetting' && <WechatLiveMiniAppSetting />}
      {page === 'shippingTplManage' && <ShippingTemplates />}
      {page === 'messageTypeManage' && <MessageTypes />}
      {page === 'consumerRanking' && <ConsumerRanking />}
      {page === 'saleTargets' && <SaleTargets />}
      {page === 'statisticsGoods' && <StatisticsGoods />}
      {page === 'statisticsUser' && <StatisticsUser />}
      {page === 'newMembers' && <NewMembers />}
      {page === 'statisticsAccess' && <StatisticsAccess />}
      {page === 'statisticsOrder' && <StatisticsOrder />}
      {page === 'statisticsSale' && <StatisticsSale />}
      {page === 'adminMerchantSettingsManage' && <AdminMerchantSettings />}
      {page === 'deliveryFundSettingsManage' && <StaffFundSettings apiPath="deliveryFundManagement" />}
      {page === 'serverFundSettingsManage' && <StaffFundSettings apiPath="serverFundManagement" />}
      {page === 'deliverManage' && <DeliverOrders />}
      {page === 'exchangeOrderManage' && <DeliverOrders variant="exchange" />}
      {page === 'cycleBuyManage' && <DeliverOrders variant="cycle" />}
      {page === 'proxyShoppingManage' && <ProxyShopping />}
      {page === 'proxyHallManage' && <ProxyHall />}
      {page === 'grabHallManage' && <GrabHall />}
      {page === 'aftersalesManage' && <AftersalesOrders />}
      {page === 'orderExportManage' && <OrderExport />}
      {page === 'couponManage' && <Coupons />}
      {page === 'rechargeSettingManage' && <RechargeSettings />}
      {page === 'rechargeGiftRecordManage' && <RechargeGiftRecords />}
      {page === 'productActivityNotes' && <ProductActivityNotes />}
      {page === 'marketingDistributionManage' && <MarketingDistribution />}
      {page === 'pointsExchangeManage' && <PointsExchanges />}
      {page === 'productGiftManage' && <ProductGifts />}
      {page === 'seckillManage' && <Seckills />}
      {page === 'auctionItemManage' && <AuctionItems />}
      {page === 'auctionSessionManage' && <AuctionSessions />}
      {page === 'auctionDepositManage' && <AuctionDeposits />}
      {page === 'auctionBreachManage' && <AuctionBreaches />}
      {page === 'auctionSettings' && <AuctionSettings />}
      {page === 'limitdiscountManage' && <TimeDiscounts />}
      {page === 'fullReductionManage' && <ProductPromotions />}
      {page === 'grouponPromotionManage' && <Groupons />}
      {page === 'inventoryQueryManage' && <InventoryQuery />}
      {page === 'productInventoryLogManage' && <ProductInventoryLogs />}
      {page === 'inventoryAdjustmentManage' && <InventoryAdjustments />}
      {page === 'inventoryGoodsArePutIntoStorageManage' && <StockRecords inOrOut={1} />}
      {page === 'inventoryGoodsArePutOutOfStorageManage' && <StockRecords inOrOut={2} />}
      {page === 'storeInventoryTransferManage' && <InventoryTransfers />}
      {page === 'enquiryManage' && <Enquiries />}
      {page === 'stockWarningManage' && <StockWarnings />}
      {page === 'productBatchExportManage' && <ProductBatch mode="export" />}
      {page === 'productBatchAddManage' && <ProductBatch mode="add" />}
      {page === 'productBatchEditManage' && <ProductBatch mode="edit" />}
      {page === 'storeInventoryCalendarManage' && <InventoryCalendars />}
      {page === 'memberTagManage' && <MemberTags />}
      {page === 'feedbackManage' && <Feedbacks />}
      {page === 'messageLogManage' && <MessageLogs />}
      {page === 'levelManageManage' && <MemberLevels />}
      {page === 'shopMemberSettingManage' && <ShopMemberSettings />}
      {page === 'shopMemberCustomerManage' && <ShopCustomers />}
      {page === 'userAuthenticationManage' && <UserAuthenticationSettings />}
      {page === 'userLevelProManage' && <MemberLevelPros />}
      {page === 'articleCategoryManage' && <ArticleCategories />}
      {page === 'kefuManageList' && <KefuList />}
      {page === 'kefuAccessSetting' && <KefuAccessSettings />}
      {page === 'kefuQuickReply' && <KefuQuickReplies />}
      {page === 'aiKnowledgeList' && <AiKnowledge />}
      {page === 'kefuAccountInfo' && <KefuAccountInfo />}
      {page === 'wechatLive' && <WechatLives />}
      {page === 'wechatLiveProduct' && <WechatLiveGoods />}
      {(page === 'videoNumberManage' || page === 'videoNumber') && <VideoNumbers />}
      {page === 'baseReceiptManage' && <ReceiptPrintersPage />}
      {page === 'salesman0' && <SalesmanOverview />}
      {page === 'analysisTableManage' && <SalesmanAnalysisTable />}
      {page === 'rankingTableManage' && <SalesmanRankingTable />}
      {page === 'promoteModeManage' && <SalesmanPromoteMode />}
      {page === 'salesmanProductManage' && <SalesmanProducts />}
      {page === 'promoterManage' && <SalesmanPromoters />}
      {page === 'subgroupManage' && <SalesmanSubgroup />}
      {page === 'salesmanDetailedManage' && <SalesmanDetailed />}
      {page === 'customerTransactionsManage' && <CustomerTransactions />}
      {page === 'performanceSettlementSettingManage' && <SalesmanSettlementSetting />}
      {page === 'performanceSettlementManage' && <SalesmanPerformanceSettlement />}
      {page === 'salesmanNoticeManage' && <SalesmanNotice />}
      {page === 'materialCategoryManage' && <SalesmanMaterialCategory />}
      {page === 'materialManage' && <SalesmanMaterial />}
      {page === 'premiumMemberManage' && <PremiumMembers />}
      {page === 'premiumMemberRightManage' && <PremiumMemberRights />}
      {page === 'intraCityDeliveryManage' && <IntraCityDelivery />}
      {page === 'homeServiceManage' && <HomeService />}
      {page === 'languagesListManage' && <LanguagesList />}
      {page === 'currencyManagementManage' && <CurrencyManagement />}
      {page === 'translationContentManage' && <TranslationContent />}
      {page === 'verbalAssociationManage' && <VerbalAssociation />}
      {page === 'areaCodeManage' && <AreaCode />}
      {page === 'aiImageSettingManage' && <AiImageSetting />}
      {page === 'statementDetails' && <StatementDetails source="shop" />}
      {page === 'vendorStatementDetails' && <StatementDetails source="vendor" />}
      {page === 'vendorAccountManage' && <VendorAccountManage />}
      {page === 'vendorFundsManage' && <VendorFundsManage />}
      {page === 'vendorFinancialLogManage' && <VendorFinancialLogManage />}
      {page === 'shopAccountManage' && <ShopAccountOverview />}
      {page === 'shopFundsManage' && <ShopFundsManage />}
      {/* financialLogManage 分支已移至下方「角色自助页面集」，按 adminType 分流 */}
      {(page === 'licensed' || page === 'copyright') && <LicensedPage />}
      {page === 'EmployeeManagement' && <ShopStaffManage />}
      {page === 'vendorUserManage' && <VendorStaffManage />}
      {page === 'bindShopManager' && <VendorBindShopManage />}
      {page === 'ShopTeamManage' && <ShopTeamSettings />}
      {page === 'ShopInfoManage' && <ShopInfoDashboard />}
      {/* ===== 角色自助页面集（商户端/供应商端，报告 §5 孤儿域）=====
       * dashboardManage / balanceManage / withdrawManage / accountListManage
       * 两端共用 key，按 adminType 分流到对应端点组件。 */}
      {page === 'dashboardManage' && (localStorage.getItem('adminType') === 'vendor' ? <VendorDashboardManage /> : <ShopDashboardManage />)}
      {page === 'balanceManage' && (localStorage.getItem('adminType') === 'vendor' ? <VendorBalanceManage /> : <ShopBalanceManage />)}
      {page === 'withdrawManage' && (localStorage.getItem('adminType') === 'vendor' ? <VendorWithdrawManage /> : <ShopWithdrawManage />)}
      {page === 'accountListManage' && (localStorage.getItem('adminType') === 'vendor' ? <VendorAccountListManage /> : <ShopAccountListManage />)}
      {page === 'shopDepositManage' && <ShopDepositManage />}
      {page === 'vendorDepositManage' && <VendorDepositManage />}
      {page === 'financialLogManage' && (localStorage.getItem('adminType') === 'vendor' ? <VendorFinancialLogManage /> : <ShopFinancialLogSelfManage />)}
      {page === 'merchantApplyManage' && <MerchantApplies />}
      {page === 'shopProductCategoryManage' && <ShopProductCategoryManage />}
      {page === 'vendorInfoManage' && <VendorInfoManage />}
      {page === 'vendorProductStockManage' && <VendorProductStockManage />}
      {page === 'vendorStockLogManage' && <VendorStockLogManage />}
      {page === 'printDesignerManage' && <PrintDesigner />}
      {page === 'EmployeeLogManagement' && <AdminLogs />}
      {page === 'offlinePaymentClaimManage' && <OfflinePaymentClaimManage />}
      {page === 'imageSearchManage' && <ImageSearchManage />}
      {page === 'shopGroupManage' && <ShopGroupManage />}
      {page === 'shopTipManage' && <ShopTipManage />}
      {page === 'purchaseOrderManage' && <PurchaseOrders />}
      {page === 'vendorPurchaseOrderManage' && <PurchaseOrders />}
      {page === 'vendorPurchaseReconciliationManage' && <PurchaseReconciliation />}
      {page === 'vendorPurchaseReturnManage' && <PurchaseReturns />}
      {page === 'purchaseReceiptManage' && <PurchaseInbound />}
      {page === 'purchaseReturnManage' && <PurchaseReturns />}
      {page === 'purchaseReconciliationManage' && <PurchaseReconciliation />}
      {page === 'selfVendorManage' && <SupplierList />}
      {page === 'selfVendorCategoryManage' && <SupplierCategories />}
      {page === 'selfVendorProductManage' && <SupplierProducts />}
      {page === 'purchaseSettingManage' && <PurchaseSetting />}
      {page === 'authorityManage' && <Authorities />}
      {page === 'materialCenter' && <MaterialCenter />}
      {/* baseNoticeManage 旧版是四 Tab 页（短信/邮件/钉钉/企业微信各走独立接口），不走通用配置页 */}
      {page === 'baseNoticeManage' && <NoticeSettings />}
      {page === 'termOrderManage' && <CreditOrders />}
      {page === 'termPayManage' && <CreditSettlements />}
      {page === 'termMemberManage' && <CreditUsers />}
      {page === 'userCertificationManage' && <UserCertifications />}
      {page === 'shopManage' && <ShopList />}
      {page === 'shopLabelManage' && <ShopLabelManage />}
      {page === 'salesmanShopManage' && <SalesmanShopManage />}
      {page === 'shopMiniProgramManage' && <ShopMiniProgramManage />}
      {page === 'applyManage' && <MerchantApplies />}
      {page === 'adminMerchantManage' && <Merchants />}
      {page === 'investmentManage' && <InvestmentContent />}
      {page === 'vendorListManage' && <VendorList />}
      {page === 'vendorProductManage' && <VendorProducts />}
      {page === 'vendorOrderManage' && <VendorOrders />}
      {/* storeSettingsManage 有专用页面 StoreSettings（自带完整 sections/renderers），
          避免与通用 AutoConfigPage 同页重复渲染两份表单。
          kefuSetting 同理走专用 KefuSettings（对齐旧版 ServiceSettings.vue 的
          按钮式客服选择 + 按类型条件渲染 + 敏感值编辑弹窗）。 */}
      {configPages[page] && page !== 'storeSettingsManage' && page !== 'kefuSetting' && (
        <AutoConfigPage
          key={page}
          {...configPages[page]}
          orderLayout={page === 'baseOrderManage'}
          productLayout={page === 'baseProductManage'}
          personalizedLayout={page === 'personalizedManage'}
          loginLayout={page === 'loginSetting'}
          onSaved={page === 'globalSetting' || page === 'seoSettings' ? applyGlobalSettings : undefined}
        />
      )}
      {page === 'seoTdkManage' && <SeoTemplateEditor />}
      {page === 'kefuSetting' && <KefuSettings />}
      {page === 'afterSaleService' && (
        <AgreementPage code="afterSalesService" title="售后服务" description="配置售后服务协议内容与启用状态。" />
      )}
      {page === 'orders' && <Orders onNavigate={changePage} />}
      {page === 'productOverviewManage' && <ProductGovernOverview />}
      {page === 'liveManage' && <WechatLives />}
      {page === 'aiKefuSetting' && <AiKefuReceptionSettings />}
      {page === 'aiReceptionRecord' && <AiReceptionRecords />}
      {page === 'aiFeatures' && <AiServiceSettings key={page} section="features" />}
      {page === 'aiSafety' && <AiServiceSettings key={page} section="safety" />}
      {page === 'invoiceSettingManage' && <InvoiceSettings />}
      {page === 'members' && <Members />}
      {page === 'customerBlacklistManage' && <CustomerBlacklist />}
      {page === 'content' && <Content />}
      {!knownPages.has(page) && <Placeholder page={page} />}
      </Suspense>
    </AdminLayout>
  );
}
