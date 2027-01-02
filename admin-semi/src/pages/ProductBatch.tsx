import { useState } from 'react';
import { Toast } from '@douyinfe/semi-ui';
import ProductBatchExport from './ProductBatchExport';
import ProductBatchImport from './ProductBatchImport';
import { getToken, getContextHeaders } from '../api';
import ProductBatchEdit from './ProductBatchEdit';
import { useI18n } from '../i18n';



export type ProductBatchMode = 'export' | 'add' | 'edit';

interface ProductBatchPageProps {
  mode: ProductBatchMode;
}


export default function ProductBatch({ mode }: ProductBatchPageProps) {
  const { t } = useI18n();
  const [downloading, setDownloading] = useState(false);
  /** 下载类接口统一处理：先判响应成败，失败时解析错误信封提示，绝不把错误 JSON 存成表格文件。 */
  const downloadBlob = async (res: Response, filename: string) => {
    if (!res.ok || /json|text\/html/i.test(res.headers.get('content-type') || '')) {
      let message = '';
      try {
        const json = await res.json();
        message = json?.msg || json?.message || '';
      } catch {
        message = '';
      }
      throw new Error(message || t('下载失败'));
    }
    const blob = await res.blob();
    if (!blob.size) throw new Error(t('下载的文件为空，请重试'));
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.click();
    URL.revokeObjectURL(url);
  };

  const downloadTemplate = async () => {
    setDownloading(true);
    try {
      const res = await fetch('/adminapi/product/productBatch/downloadTemplate', {
        headers: { ...getContextHeaders(), Authorization: `Bearer ${getToken()}` },
      });
      await downloadBlob(res, t('商品批量导入模板.xlsx'));
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('模板下载失败') });
    } finally {
      setDownloading(false);
    }
  };

  if (mode === 'export') return <ProductBatchExport downloadBlob={downloadBlob} />;

  const upload = <ProductBatchImport downloading={downloading} onDownload={downloadTemplate} />;
  return mode === 'add' ? upload : <ProductBatchEdit upload={upload} />;
}
