import request from "@/utils/request";

// 旧 IM 系（im 页用，无 noSkipLogin）
export const getConversationList = (params: any) => request({ prefix: "/im/", url: "conversation/conversation/list", method: "get", params });
export const getMessageList = (params: any) => request({ prefix: "/im/", url: "conversation/message/list", method: "get", params });
export const sendMessage = (data: any) => request({ prefix: "/im/", url: "conversation/message/send", method: "post", data });
export const setMessageRead = (data: any) => request({ prefix: "/im/", url: "conversation/message/setRead", method: "post", data });
