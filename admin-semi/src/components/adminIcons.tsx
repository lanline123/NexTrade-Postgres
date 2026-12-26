import { convertIcon } from '@douyinfe/semi-icons/lib/es/components/Icon';
import {
  type LucideIcon,
  AlignCenter, AlignJustify, AlignLeft, AlignRight, ArrowDown, ArrowLeft, ArrowRight,
  ArrowRightLeft, ArrowUp, BadgeCheck, Banknote, Bell, Bold, Book,
  BookOpen, BookOpenText, BriefcaseBusiness, Building2, CalendarClock, CalendarDays, Camera,
  CaseSensitive, ChartColumn, ChartNoAxesColumn, ChartPie, Check, ChevronDown, ChevronLeft,
  ChevronRight, ChevronUp, ChevronsLeft, ChevronsRight, CircleAlert, CircleCheck, CircleHelp,
  CirclePlay, CircleX, ClipboardList, Clock, Cloud, CloudAlert, Code,
  Coins, ContactRound, Copy, CreditCard, Crown, Disc, Download,
  Ellipsis, Eye, EyeOff, FastForward, File, FileOutput, FileSpreadsheet,
  FileText, Flag, FlipHorizontal, Folder, FolderOpen, Gift, Globe,
  Grid2X2, GripVertical, HandCoins, Heading, Heading1, Heading2, Heading3, Heading4,
  Heading5, Heading6, Headset, History, House, IdCard, Image,
  Images, Inbox, Info, Italic, KeyRound, Languages, Layers,
  LayoutGrid, LayoutTemplate, Link, Link2, List, ListFilter, ListOrdered,
  LockKeyhole, LogOut, MapPin, Maximize, Maximize2, Menu, MessageSquare,
  Minimize2, Minus, Monitor, Music, Newspaper, Package, Palette,
  PanelLeft, PanelsTopLeft, Paperclip, Pause, Phone, PictureInPicture2, Pipette,
  Play, Plus, QrCode, Quote, Radio, ReceiptText, Redo2,
  RefreshCw, Regex, Rewind, RotateCcw, RotateCw, Save, Scaling,
  Scan, Search, Send, SendHorizontal, Server, Settings, Share2,
  ShieldCheck, ShoppingBag, ShoppingCart, Smartphone, Sparkles, Square, SquarePen,
  Star, Strikethrough, Tag, ThumbsUp, Trash2, TriangleAlert, Type,
  Undo2, Upload, UserRound, UserRoundCog, UsersRound, Video, Volume1,
  Volume2, VolumeOff, VolumeX, WholeWord, Wrench, X,
} from 'lucide-react';

// 保留 Semi 的自定义图标入口和控件状态标记（如单选圆点、加载动画）。
export { default, convertIcon } from '@douyinfe/semi-icons/lib/es/components/Icon';
export * from '@douyinfe/semi-icons/lib/es/icons';

// 保留原有 class、尺寸、旋转、ref 和按钮识别逻辑，只替换 SVG。
function rounded(Glyph: LucideIcon, type: string) {
  return convertIcon(() => <Glyph size="1em" strokeWidth={1.8} aria-hidden="true" />, type);
}

export const IconAISearchLevel2 = /* @__PURE__ */ rounded(Sparkles, 'ai_search_level_2');
export const IconAlertCircle = /* @__PURE__ */ rounded(CircleAlert, 'alert_circle');
export const IconAlertTriangle = /* @__PURE__ */ rounded(TriangleAlert, 'alert_triangle');
export const IconAlignCenter = /* @__PURE__ */ rounded(AlignCenter, 'align_center');
export const IconAlignJustify = /* @__PURE__ */ rounded(AlignJustify, 'align_justify');
export const IconAlignLeft = /* @__PURE__ */ rounded(AlignLeft, 'align_left');
export const IconAlignRight = /* @__PURE__ */ rounded(AlignRight, 'align_right');
export const IconApartment = /* @__PURE__ */ rounded(Building2, 'apartment');
export const IconApps = /* @__PURE__ */ rounded(LayoutGrid, 'apps');
export const IconArrowDown = /* @__PURE__ */ rounded(ArrowDown, 'arrow_down');
export const IconArrowLeft = /* @__PURE__ */ rounded(ArrowLeft, 'arrow_left');
export const IconArrowRight = /* @__PURE__ */ rounded(ArrowRight, 'arrow_right');
export const IconArrowUp = /* @__PURE__ */ rounded(ArrowUp, 'arrow_up');
export const IconArticle = /* @__PURE__ */ rounded(Newspaper, 'article');
export const IconBackward = /* @__PURE__ */ rounded(Rewind, 'backward');
export const IconBarChartVStroked = /* @__PURE__ */ rounded(ChartColumn, 'bar_chart_v_stroked');
export const IconBell = /* @__PURE__ */ rounded(Bell, 'bell');
export const IconBold = /* @__PURE__ */ rounded(Bold, 'bold');
export const IconBook = /* @__PURE__ */ rounded(Book, 'book');
export const IconBookOpenStroked = /* @__PURE__ */ rounded(BookOpen, 'book_open_stroked');
export const IconBox = /* @__PURE__ */ rounded(Package, 'box');
export const IconBriefcase = /* @__PURE__ */ rounded(BriefcaseBusiness, 'briefcase');
export const IconBriefStroked = /* @__PURE__ */ rounded(ClipboardList, 'brief_stroked');
export const IconCalendar = /* @__PURE__ */ rounded(CalendarDays, 'calendar');
export const IconCalendarClock = /* @__PURE__ */ rounded(CalendarClock, 'calendar_clock');
export const IconCalendarClockStroked = /* @__PURE__ */ rounded(CalendarClock, 'calendar_clock_stroked');
export const IconCamera = /* @__PURE__ */ rounded(Camera, 'camera');
export const IconCaretdown = /* @__PURE__ */ rounded(ChevronDown, 'caretdown');
export const IconCaretup = /* @__PURE__ */ rounded(ChevronUp, 'caretup');
export const IconCart = /* @__PURE__ */ rounded(ShoppingCart, 'cart');
export const IconCartStroked = /* @__PURE__ */ rounded(ShoppingCart, 'cart_stroked');
export const IconCaseSensitive = /* @__PURE__ */ rounded(CaseSensitive, 'case_sensitive');
export const IconChainStroked = /* @__PURE__ */ rounded(Link2, 'chain_stroked');
export const IconCheckboxIndeterminate = /* @__PURE__ */ rounded(Minus, 'checkbox_indeterminate');
export const IconCheckboxTick = /* @__PURE__ */ rounded(Check, 'checkbox_tick');
export const IconCheckCircleStroked = /* @__PURE__ */ rounded(CircleCheck, 'check_circle_stroked');
export const IconChevronDown = /* @__PURE__ */ rounded(ChevronDown, 'chevron_down');
export const IconChevronLeft = /* @__PURE__ */ rounded(ChevronLeft, 'chevron_left');
export const IconChevronRight = /* @__PURE__ */ rounded(ChevronRight, 'chevron_right');
export const IconChevronRightStroked = /* @__PURE__ */ rounded(ChevronRight, 'chevron_right_stroked');
export const IconChevronUp = /* @__PURE__ */ rounded(ChevronUp, 'chevron_up');
export const IconClear = /* @__PURE__ */ rounded(CircleX, 'clear');
export const IconClock = /* @__PURE__ */ rounded(Clock, 'clock');
export const IconClose = /* @__PURE__ */ rounded(X, 'close');
export const IconCloud = /* @__PURE__ */ rounded(Cloud, 'cloud');
export const IconCloudStroked = /* @__PURE__ */ rounded(Cloud, 'cloud_stroked');
export const IconCode = /* @__PURE__ */ rounded(Code, 'code');
export const IconCodeStroked = /* @__PURE__ */ rounded(Code, 'code_stroked');
export const IconCoinMoney = /* @__PURE__ */ rounded(Coins, 'coin_money');
export const IconColorPalette = /* @__PURE__ */ rounded(Palette, 'color_palette');
export const IconComment = /* @__PURE__ */ rounded(MessageSquare, 'comment');
export const IconCopy = /* @__PURE__ */ rounded(Copy, 'copy');
export const IconCopyStroked = /* @__PURE__ */ rounded(Copy, 'copy_stroked');
export const IconCreditCard = /* @__PURE__ */ rounded(CreditCard, 'credit_card');
export const IconCreditCardStroked = /* @__PURE__ */ rounded(CreditCard, 'credit_card_stroked');
export const IconCrossCircleStroked = /* @__PURE__ */ rounded(CircleX, 'cross_circle_stroked');
export const IconCrossStroked = /* @__PURE__ */ rounded(X, 'cross_stroked');
export const IconCrown = /* @__PURE__ */ rounded(Crown, 'crown');
export const IconCustomerSupport = /* @__PURE__ */ rounded(Headset, 'customer_support');
export const IconDelete = /* @__PURE__ */ rounded(Trash2, 'delete');
export const IconDeleteStroked = /* @__PURE__ */ rounded(Trash2, 'delete_stroked');
export const IconDesktop = /* @__PURE__ */ rounded(Monitor, 'desktop');
export const IconDisc = /* @__PURE__ */ rounded(Disc, 'disc');
export const IconDoubleChevronLeft = /* @__PURE__ */ rounded(ChevronsLeft, 'double_chevron_left');
export const IconDoubleChevronRight = /* @__PURE__ */ rounded(ChevronsRight, 'double_chevron_right');
export const IconDownload = /* @__PURE__ */ rounded(Download, 'download');
export const IconDownloadStroked = /* @__PURE__ */ rounded(Download, 'download_stroked');
export const IconEdit = /* @__PURE__ */ rounded(SquarePen, 'edit');
export const IconEditStroked = /* @__PURE__ */ rounded(SquarePen, 'edit_stroked');
export const IconExcel = /* @__PURE__ */ rounded(FileSpreadsheet, 'excel');
export const IconExit = /* @__PURE__ */ rounded(LogOut, 'exit');
export const IconExport = /* @__PURE__ */ rounded(FileOutput, 'export');
export const IconEyeClosed = /* @__PURE__ */ rounded(EyeOff, 'eye_closed');
export const IconEyeClosedSolid = /* @__PURE__ */ rounded(EyeOff, 'eye_closed_solid');
export const IconEyedropper = /* @__PURE__ */ rounded(Pipette, 'eyedropper');
export const IconEyeOpened = /* @__PURE__ */ rounded(Eye, 'eye_opened');
export const IconFastForward = /* @__PURE__ */ rounded(FastForward, 'fast_forward');
export const IconFile = /* @__PURE__ */ rounded(File, 'file');
export const IconFilter = /* @__PURE__ */ rounded(ListFilter, 'filter');
export const IconFilterStroked = /* @__PURE__ */ rounded(ListFilter, 'filter_stroked');
export const IconFlag = /* @__PURE__ */ rounded(Flag, 'flag');
export const IconFlagStroked = /* @__PURE__ */ rounded(Flag, 'flag_stroked');
export const IconFlipHorizontal = /* @__PURE__ */ rounded(FlipHorizontal, 'flip_horizontal');
export const IconFolder = /* @__PURE__ */ rounded(Folder, 'folder');
export const IconFolderOpen = /* @__PURE__ */ rounded(FolderOpen, 'folder_open');
export const IconFullScreenStroked = /* @__PURE__ */ rounded(Maximize, 'full_screen_stroked');
export const IconGallery = /* @__PURE__ */ rounded(Images, 'gallery');
export const IconGift = /* @__PURE__ */ rounded(Gift, 'gift');
export const IconGiftStroked = /* @__PURE__ */ rounded(Gift, 'gift_stroked');
export const IconGlobe = /* @__PURE__ */ rounded(Globe, 'globe');
export const IconGridStroked = /* @__PURE__ */ rounded(Grid2X2, 'grid_stroked');
export const IconGridView = /* @__PURE__ */ rounded(LayoutGrid, 'grid_view');
export const IconH1 = /* @__PURE__ */ rounded(Heading1, 'h1');
export const IconH2 = /* @__PURE__ */ rounded(Heading2, 'h2');
export const IconH3 = /* @__PURE__ */ rounded(Heading3, 'h3');
export const IconH4 = /* @__PURE__ */ rounded(Heading4, 'h4');
export const IconH5 = /* @__PURE__ */ rounded(Heading5, 'h5');
export const IconH6 = /* @__PURE__ */ rounded(Heading6, 'h6');
export const IconHn = /* @__PURE__ */ rounded(Heading, 'hn');
export const IconHandle = /* @__PURE__ */ rounded(GripVertical, 'handle');
export const IconHelpCircle = /* @__PURE__ */ rounded(CircleHelp, 'help_circle');
export const IconHistogram = /* @__PURE__ */ rounded(ChartNoAxesColumn, 'histogram');
export const IconHistory = /* @__PURE__ */ rounded(History, 'history');
export const IconHome = /* @__PURE__ */ rounded(House, 'home');
export const IconHomeStroked = /* @__PURE__ */ rounded(House, 'home_stroked');
export const IconIdCard = /* @__PURE__ */ rounded(IdCard, 'id_card');
export const IconImage = /* @__PURE__ */ rounded(Image, 'image');
export const IconImageStroked = /* @__PURE__ */ rounded(Image, 'image_stroked');
export const IconInbox = /* @__PURE__ */ rounded(Inbox, 'inbox');
export const IconInfoCircle = /* @__PURE__ */ rounded(Info, 'info_circle');
export const IconItalic = /* @__PURE__ */ rounded(Italic, 'italic');
export const IconKeyStroked = /* @__PURE__ */ rounded(KeyRound, 'key_stroked');
export const IconLanguage = /* @__PURE__ */ rounded(Languages, 'language');
export const IconLayers = /* @__PURE__ */ rounded(Layers, 'layers');
export const IconLikeThumb = /* @__PURE__ */ rounded(ThumbsUp, 'like_thumb');
export const IconLink = /* @__PURE__ */ rounded(Link, 'link');
export const IconList = /* @__PURE__ */ rounded(List, 'list');
export const IconLive = /* @__PURE__ */ rounded(Radio, 'live');
export const IconLock = /* @__PURE__ */ rounded(LockKeyhole, 'lock');
export const IconMapPin = /* @__PURE__ */ rounded(MapPin, 'map_pin');
export const IconMarginStroked = /* @__PURE__ */ rounded(PanelsTopLeft, 'margin_stroked');
export const IconMaximize = /* @__PURE__ */ rounded(Maximize2, 'maximize');
export const IconMember = /* @__PURE__ */ rounded(ContactRound, 'member');
export const IconMenu = /* @__PURE__ */ rounded(Menu, 'menu');
export const IconMinimize = /* @__PURE__ */ rounded(Minimize2, 'minimize');
export const IconMiniPlayer = /* @__PURE__ */ rounded(PictureInPicture2, 'mini_player');
export const IconMinus = /* @__PURE__ */ rounded(Minus, 'minus');
export const IconMoneyExchangeStroked = /* @__PURE__ */ rounded(ArrowRightLeft, 'money_exchange_stroked');
export const IconMonitorStroked = /* @__PURE__ */ rounded(Monitor, 'monitor_stroked');
export const IconMore = /* @__PURE__ */ rounded(Ellipsis, 'more');
export const IconMoreStroked = /* @__PURE__ */ rounded(Ellipsis, 'more_stroked');
export const IconMusic = /* @__PURE__ */ rounded(Music, 'music');
export const IconMute = /* @__PURE__ */ rounded(VolumeX, 'mute');
export const IconNoteMoney = /* @__PURE__ */ rounded(Banknote, 'note_money');
export const IconOrderedList = /* @__PURE__ */ rounded(ListOrdered, 'ordered_list');
export const IconPaperclip = /* @__PURE__ */ rounded(Paperclip, 'paperclip');
export const IconPause = /* @__PURE__ */ rounded(Pause, 'pause');
export const IconPdf = /* @__PURE__ */ rounded(FileText, 'pdf');
export const IconPhone = /* @__PURE__ */ rounded(Phone, 'phone');
export const IconPieChartStroked = /* @__PURE__ */ rounded(ChartPie, 'pie_chart_stroked');
export const IconPlay = /* @__PURE__ */ rounded(Play, 'play');
export const IconPlayCircle = /* @__PURE__ */ rounded(CirclePlay, 'play_circle');
export const IconPlus = /* @__PURE__ */ rounded(Plus, 'plus');
export const IconPriceTag = /* @__PURE__ */ rounded(Tag, 'price_tag');
export const IconQrCode = /* @__PURE__ */ rounded(QrCode, 'qr_code');
export const IconQuote = /* @__PURE__ */ rounded(Quote, 'quote');
export const IconRealSizeStroked = /* @__PURE__ */ rounded(Scan, 'real_size_stroked');
export const IconRedo = /* @__PURE__ */ rounded(Redo2, 'redo');
export const IconRedoStroked = /* @__PURE__ */ rounded(Redo2, 'redo_stroked');
export const IconRefresh = /* @__PURE__ */ rounded(RefreshCw, 'refresh');
export const IconRefresh2 = /* @__PURE__ */ rounded(RotateCw, 'refresh2');
export const IconRegExp = /* @__PURE__ */ rounded(Regex, 'reg_exp');
export const IconRestart = /* @__PURE__ */ rounded(RotateCcw, 'restart');
export const IconRotate = /* @__PURE__ */ rounded(RotateCw, 'rotate');
export const IconSafe = /* @__PURE__ */ rounded(ShieldCheck, 'safe');
export const IconSave = /* @__PURE__ */ rounded(Save, 'save');
export const IconScan = /* @__PURE__ */ rounded(Scan, 'scan');
export const IconSearch = /* @__PURE__ */ rounded(Search, 'search');
export const IconSend = /* @__PURE__ */ rounded(Send, 'send');
export const IconSendMsgStroked = /* @__PURE__ */ rounded(SendHorizontal, 'send_msg_stroked');
export const IconServer = /* @__PURE__ */ rounded(Server, 'server');
export const IconSetting = /* @__PURE__ */ rounded(Settings, 'setting');
export const IconSettingStroked = /* @__PURE__ */ rounded(Settings, 'setting_stroked');
export const IconShare = /* @__PURE__ */ rounded(Share2, 'share');
export const IconShareMoneyStroked = /* @__PURE__ */ rounded(HandCoins, 'share_money_stroked');
export const IconShareStroked = /* @__PURE__ */ rounded(Share2, 'share_stroked');
export const IconShoppingBag = /* @__PURE__ */ rounded(ShoppingBag, 'shopping_bag');
export const IconShoppingBagStroked = /* @__PURE__ */ rounded(ShoppingBag, 'shopping_bag_stroked');
export const IconSidebar = /* @__PURE__ */ rounded(PanelLeft, 'sidebar');
export const IconSmartphoneStroked = /* @__PURE__ */ rounded(Smartphone, 'smartphone_stroked');
export const IconStar = /* @__PURE__ */ rounded(Star, 'star');
export const IconStarStroked = /* @__PURE__ */ rounded(Star, 'star_stroked');
export const IconStop = /* @__PURE__ */ rounded(Square, 'stop');
export const IconStoryStroked = /* @__PURE__ */ rounded(BookOpenText, 'story_stroked');
export const IconStrikeThrough = /* @__PURE__ */ rounded(Strikethrough, 'strike_through');
export const IconTaskMoneyStroked = /* @__PURE__ */ rounded(ReceiptText, 'task_money_stroked');
export const IconTemplateStroked = /* @__PURE__ */ rounded(LayoutTemplate, 'template_stroked');
export const IconText = /* @__PURE__ */ rounded(Type, 'text');
export const IconTextStroked = /* @__PURE__ */ rounded(Type, 'text_stroked');
export const IconThumbUpStroked = /* @__PURE__ */ rounded(ThumbsUp, 'thumb_up_stroked');
export const IconTick = /* @__PURE__ */ rounded(Check, 'tick');
export const IconTickCircle = /* @__PURE__ */ rounded(CircleCheck, 'tick_circle');
export const IconTreeTriangleDown = /* @__PURE__ */ rounded(ChevronDown, 'tree_triangle_down');
export const IconTreeTriangleRight = /* @__PURE__ */ rounded(ChevronRight, 'tree_triangle_right');
export const IconUndo = /* @__PURE__ */ rounded(Undo2, 'undo');
export const IconUpload = /* @__PURE__ */ rounded(Upload, 'upload');
export const IconUploadError = /* @__PURE__ */ rounded(CloudAlert, 'upload_error');
export const IconUser = /* @__PURE__ */ rounded(UserRound, 'user');
export const IconUserGroup = /* @__PURE__ */ rounded(UsersRound, 'user_group');
export const IconUserSetting = /* @__PURE__ */ rounded(UserRoundCog, 'user_setting');
export const IconVerify = /* @__PURE__ */ rounded(BadgeCheck, 'verify');
export const IconVideo = /* @__PURE__ */ rounded(Video, 'video');
export const IconVolume1 = /* @__PURE__ */ rounded(Volume1, 'volume_1');
export const IconVolume2 = /* @__PURE__ */ rounded(Volume2, 'volume_2');
export const IconVolumnSilent = /* @__PURE__ */ rounded(VolumeOff, 'volumn_silent');
export const IconWholeWord = /* @__PURE__ */ rounded(WholeWord, 'whole_word');
export const IconWindowAdaptionStroked = /* @__PURE__ */ rounded(Scaling, 'window_adaption_stroked');
export const IconWord = /* @__PURE__ */ rounded(FileText, 'word');
export const IconWrench = /* @__PURE__ */ rounded(Wrench, 'wrench');
