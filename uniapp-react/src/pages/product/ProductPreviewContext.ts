import { createContext, useContext } from "react";

import type { ProductPreviewSettings } from "../../../../shared/product-detail/previewSettings";

// Only the embedded product settings preview supplies a draft. Never write it to the storefront store.
export const ProductPreviewContext = createContext<ProductPreviewSettings | undefined>(undefined);
export const useProductPreview = () => useContext(ProductPreviewContext);
