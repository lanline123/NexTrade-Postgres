import type { ReactNode } from "react";
import { Popup } from "@nutui/nutui-react-taro";

interface Props {
    /** 是否显示（旧 show，对应 update:show） */
    show?: boolean;
    showClose?: boolean;
    overlay?: boolean;
    position?: "top" | "bottom" | "center" | "right" | "left";
    round?: string | number;
    backgroundColor?: string;
    customStyle?: Record<string, any>;
    /** 点击遮罩是否关闭（旧 maskClick → up-popup close-on-click-overlay） */
    maskClick?: boolean;
    zIndex?: number;
    /** 旧 height：原版定义后未传入 up-popup（死字段），保留 prop 兼容 */
    height?: string;
    onUpdateShow?: (show: boolean) => void;
    /** 旧 change 事件：{show, position} */
    onChange?: (e: { show: boolean; position: string }) => void;
    /** 旧 handleShade：点击遮罩 */
    onHandleShade?: () => void;
    onClose?: () => void;
    children?: ReactNode;
}

/**
 * 弹窗（自旧 tig-popup.vue 等价封装，旧内部封装 uview-plus up-popup）。
 * 此前各处直接使用 NutUI Popup（多处注释注明“旧 tig-popup → NutUI Popup”）；
 * 本组件按旧 props/events 收口为统一入口，底层即 NutUI Popup。
 */
export default function TigPopup({
    show = false,
    showClose = true,
    overlay = true,
    position = "bottom",
    round = 10,
    backgroundColor = "#fff",
    customStyle,
    maskClick = true,
    zIndex = 201,
    height: _height = "50vh",
    onUpdateShow,
    onChange,
    onHandleShade,
    onClose,
    children
}: Props) {
    void _height;
    const close = () => {
        onUpdateShow?.(false);
        onChange?.({ show: false, position });
        onClose?.();
    };
    const roundPx = typeof round === "number" ? `${round}px` : /^\d+(\.\d+)?$/.test(String(round)) ? `${round}px` : String(round);
    const roundStyle: Record<string, string> =
        !round || round === "0"
            ? {}
            : position === "bottom"
              ? { borderTopLeftRadius: roundPx, borderTopRightRadius: roundPx }
              : position === "top"
                ? { borderBottomLeftRadius: roundPx, borderBottomRightRadius: roundPx }
                : position === "left"
                  ? { borderTopRightRadius: roundPx, borderBottomRightRadius: roundPx }
                  : position === "right"
                    ? { borderTopLeftRadius: roundPx, borderBottomLeftRadius: roundPx }
                    : { borderRadius: roundPx };
    return (
        <Popup
            visible={show}
            position={position as any}
            closeable={showClose}
            overlay={overlay}
            zIndex={zIndex}
            closeOnOverlayClick={maskClick}
            round={!!round}
            style={{ background: backgroundColor, ...roundStyle, ...(customStyle || {}) }}
            onOverlayClick={() => {
                onHandleShade?.();
                if (maskClick) close();
            }}
            onClose={close}
        >
            {children}
        </Popup>
    );
}
