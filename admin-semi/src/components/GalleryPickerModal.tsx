import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent as ReactDragEvent } from 'react';
import {
  Button,
  Dropdown,
  Input,
  Modal,
  Radio,
  RadioGroup,
  Toast,
} from '@douyinfe/semi-ui';
import { IconClose, IconGallery, IconTick, IconPlayCircle, IconSearch, IconVideo } from '@douyinfe/semi-icons';
import { apiGet, apiPost, isDemo } from '../api';
import type { ImageLimits } from '../utils/compressImage';
import { imageUploadBatch, uploadGalleryFile } from './galleryUpload';
import { useI18n } from '../i18n';
import { ListPager } from '../framework/ListControls';
import EmptyState from '../framework/EmptyState';
import './gallery-picker.css';
import { confirmDelete } from '../framework/confirm';

interface MediaItem {
  id?: number;
  picId?: number;
  galleryId?: number;
  picName?: string;
  videoName?: string;
  picUrl?: string;
  picThumb?: string;
  videoUrl?: string;
  videoCover?: string;
  videoFirstFrame?: string;
}

interface RawGalleryNode {
  id?: number;
  galleryId?: number;
  parentId?: number;
  name?: string;
  galleryName?: string;
  picCount?: number;
  children?: RawGalleryNode[];
}

interface GalleryTreeNode {
  id: number;
  parentId: number;
  name: string;
  count: number;
  children: GalleryTreeNode[];
}

interface GalleryPickerModalProps {
  visible: boolean;
  selectionOnly?: boolean;
  mediaType?: 'image' | 'video';
  multiple?: boolean;
  limit?: number;
  imageLimits?: ImageLimits;
  onCancel: () => void;
  onConfirm: (urls: string[]) => void;
}

const PAGE_SIZE = 30;
const SKELETON_COUNT = 15;

const normalizeTree = (nodes: RawGalleryNode[]): GalleryTreeNode[] =>
  (nodes || []).map((node) => ({
    id: Number(node.galleryId ?? node.id ?? 0),
    parentId: Number(node.parentId ?? 0),
    name: node.galleryName || node.name || '',
    count: Number(node.picCount ?? 0),
    children: normalizeTree(node.children || []),
  }));

const filterTree = (nodes: GalleryTreeNode[], keyword: string): GalleryTreeNode[] => {
  const text = keyword.trim().toLowerCase();
  if (!text) return nodes;
  return nodes.reduce<GalleryTreeNode[]>((acc, node) => {
    const children = filterTree(node.children, keyword);
    if (node.name.toLowerCase().includes(text) || children.length) {
      acc.push({ ...node, children });
    }
    return acc;
  }, []);
};

export default function GalleryPickerModal({
  visible,
  selectionOnly = false,
  mediaType = 'image',
  multiple = true,
  limit,
  imageLimits,
  onCancel,
  onConfirm,
}: GalleryPickerModalProps) {
  const { t } = useI18n();
  const isVideo = mediaType === 'video';
  const [keyword, setKeyword] = useState('');
  const [search, setSearch] = useState('');
  const [foldersOpen, setFoldersOpen] = useState(false);
  const [loadError, setLoadError] = useState('');
  const treeRequest = useRef(0);
  const [treeError, setTreeError] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const [groupKeyword, setGroupKeyword] = useState('');
  const [galleryId, setGalleryId] = useState(0);
  const [expandedIds, setExpandedIds] = useState<number[]>([]);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<MediaItem[]>([]);
  const [total, setTotal] = useState(0);
  const [tree, setTree] = useState<GalleryTreeNode[]>([]);
  const [selected, setSelected] = useState<Array<{ url: string; thumb: string; name: string }>>([]);
  const capacity = multiple ? limit : 1;
  const full = capacity !== undefined && selected.length >= capacity;
  const [loading, setLoading] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [fileDragOver, setFileDragOver] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [dragId, setDragId] = useState<number | null>(null);
  const [dropFolderId, setDropFolderId] = useState<number | null>(null);
  const [dragFolderId, setDragFolderId] = useState<number | null>(null);
  const [dropHint, setDropHint] = useState<{
    id: number;
    zone: 'before' | 'after' | 'inside';
  } | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formMode, setFormMode] = useState<'create' | 'renameFolder' | 'renameItem'>('create');
  const [formParentId, setFormParentId] = useState(0);
  const [formFolder, setFormFolder] = useState<GalleryTreeNode | null>(null);
  const [formTarget, setFormTarget] = useState<MediaItem | null>(null);
  const [formName, setFormName] = useState('');
  const [formSaving, setFormSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const urlOf = (item: MediaItem) => (isVideo ? item.videoUrl || '' : item.picUrl || item.picThumb || '');
  const thumbOf = (item: MediaItem) =>
    isVideo ? item.videoCover || item.videoFirstFrame || '' : item.picThumb || item.picUrl || '';
  const nameOf = (item: MediaItem) => (isVideo ? item.videoName || '' : item.picName || '');
  const idOf = (item: MediaItem) => Number(isVideo ? item.id ?? 0 : item.picId ?? 0);

  const loadTree = async () => {
    const request = ++treeRequest.current;
    setTreeError(false);
    try {
      if (isVideo) {
        const result = await apiGet<any>('/setting/galleryVideo/getAllCategory');
        if (request !== treeRequest.current) return;
        setTree(normalizeTree(Array.isArray(result) ? result : result?.records || []));
      } else {
        const result = await apiGet<{ records?: RawGalleryNode[] }>('/setting/gallery/tree', {
          type: 'image',
        });
        if (request !== treeRequest.current) return;
        setTree(normalizeTree(result?.records || []));
      }
    } catch {
      if (request === treeRequest.current) setTreeError(true);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setSelected([]);
    setKeyword('');
    setSearch('');
    setFoldersOpen(false);
    setItems([]);
    setTree([]);
    setTotal(0);
    setLoadError('');
    setGroupKeyword('');
    setGalleryId(0);
    setExpandedIds([]);
    setPage(1);
    void loadTree();
    return () => { treeRequest.current += 1; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, isVideo]);

  useEffect(() => {
    if (!visible || isDemo()) return;
    let alive = true;
    setLoading(true);
    setLoadError('');
    gridRef.current?.scrollTo(0, 0);
    const endpoint = isVideo ? '/setting/galleryVideoInfo/list' : '/setting/galleryPic/list';
    const params = isVideo
      ? {
          page,
          size: PAGE_SIZE,
          id: galleryId || undefined,
          keyword: search || undefined,
          sortOrder: 'desc',
        }
      : {
          page,
          size: PAGE_SIZE,
          galleryId: galleryId || undefined,
          keyword: search || undefined,
          sortOrder: 'desc',
        };
    apiGet<any>(endpoint, params)
      .then((result) => {
        if (!alive) return;
        const pageData = isVideo ? result?.galleryVideoInfoPage : result?.galleryPicPage;
        const records: MediaItem[] = pageData?.records || result?.records || result?.list || [];
        const count = Number(pageData?.total ?? result?.total ?? records.length);
        if (!records.length && page > 1 && count <= (page - 1) * PAGE_SIZE) {
          setPage(Math.max(1, Math.ceil(count / PAGE_SIZE)));
          return;
        }
        setItems(records.filter((item) => urlOf(item)));
        setTotal(count);
      })
      .catch((error) => {
        if (!alive) return;
        setItems([]);
        setTotal(0);
        setLoadError(error instanceof Error ? error.message : t('加载素材失败'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, page, galleryId, search, reloadKey, isVideo, t]);

  const applySearch = (text: string) => {
    setPage(1);
    setSearch(text.trim());
  };

  useEffect(() => {
    if (!visible || keyword.trim() === search) return;
    const timer = window.setTimeout(() => applySearch(keyword), 300);
    return () => window.clearTimeout(timer);
  }, [visible, keyword, search]);

  const visibleTree = useMemo(() => filterTree(tree, groupKeyword), [tree, groupKeyword]);

  const selectedFolderName = useMemo(() => {
    if (galleryId === 0) return isVideo ? t('全部视频') : t('全部图片');
    const find = (nodes: GalleryTreeNode[]): string | undefined => {
      for (const node of nodes) {
        if (node.id === galleryId) return node.name;
        const hit = find(node.children);
        if (hit) return hit;
      }
      return undefined;
    };
    return find(tree) || (isVideo ? t('全部视频') : t('全部图片'));
  }, [galleryId, tree, isVideo, t]);

  const toggleExpand = (id: number) => {
    setExpandedIds((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  };

  const selectFolder = (id: number) => {
    setFoldersOpen(false);
    setGalleryId(id);
    setPage(1);
  };

  const toggleSelect = (item: MediaItem) => {
    const url = urlOf(item);
    if (!url) return;
    const picked = { url, thumb: thumbOf(item), name: nameOf(item) };
    if (selected.some(entry => entry.url === url)) {
      setSelected(current => current.filter(entry => entry.url !== url));
    } else if (!multiple) {
      setSelected([picked]);
    } else if (full) {
      Toast.warning({ content: t('最多选择 {count} 项', { count: capacity }) });
    } else {
      setSelected(current => current.some(entry => entry.url === url) ||
        (capacity !== undefined && current.length >= capacity) ? current : [...current, picked]);
    }
  };

  const beforeClick = useRef<string[]>([]);
  const pickAndConfirm = (item: MediaItem) => {
    const url = urlOf(item);
    if (!url || uploading) return;
    if (!multiple) return onConfirm([url]);
    const urls = beforeClick.current;
    if (urls.includes(url)) onConfirm(urls);
    else if (capacity === undefined || urls.length < capacity) onConfirm([...urls, url]);
  };

  const moveItemToFolder = async (folderId: number) => {
    const itemId = dragId;
    setDragId(null);
    setDropFolderId(null);
    if (!itemId || folderId === galleryId) return;
    try {
      await apiPost('/setting/galleryPic/transfer', {
        ids: [itemId],
        targetGalleryId: folderId,
        type: isVideo ? 'video' : 'image',
      });
      Toast.success({ content: t('移动成功') });
      setReloadKey((key) => key + 1);
      void loadTree();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('移动失败') });
    }
  };

  const openCreateFolder = (parentId: number) => {
    setFormMode('create');
    setFormParentId(parentId);
    setFormFolder(null);
    setFormTarget(null);
    setFormName('');
    setFormOpen(true);
  };

  const openRenameFolder = (node: GalleryTreeNode) => {
    setFormMode('renameFolder');
    setFormFolder(node);
    setFormTarget(null);
    setFormName(node.name);
    setFormOpen(true);
  };

  const openRenameItem = (item: MediaItem) => {
    setFormMode('renameItem');
    setFormTarget(item);
    setFormFolder(null);
    setFormName(nameOf(item));
    setFormOpen(true);
  };

  const submitForm = async () => {
    const name = formName.trim();
    if (!name) {
      Toast.warning({
        content:
          formMode === 'create' || formMode === 'renameFolder'
            ? t('请输入分组名称')
            : isVideo
              ? t('请输入视频名称')
              : t('请输入图片名称'),
      });
      return;
    }
    setFormSaving(true);
    try {
      if (formMode === 'create') {
        await apiPost(
          isVideo ? '/setting/galleryVideo/create' : '/setting/gallery/create',
          isVideo ? { parentId: formParentId, name } : { parentId: formParentId, galleryName: name },
        );
        setExpandedIds((current) =>
          current.includes(formParentId) ? current : [...current, formParentId],
        );
        void loadTree();
      } else if (formMode === 'renameFolder' && formFolder) {
        await apiPost(
          isVideo ? '/setting/galleryVideo/update' : '/setting/gallery/update',
          isVideo
            ? { id: formFolder.id, parentId: formFolder.parentId ?? 0, name }
            : {
                id: formFolder.id,
                parentId: formFolder.parentId ?? 0,
                galleryName: name,
              },
        );
        void loadTree();
      } else if (formTarget) {
        if (isVideo) {
          await apiPost('/setting/galleryVideoInfo/update', { ...formTarget, videoName: name });
        } else {
          await apiPost('/setting/galleryPic/updateField', {
            id: idOf(formTarget),
            field: 'picName',
            val: name,
          });
        }
      }
      Toast.success({ content: t('保存成功') });
      setFormOpen(false);
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('保存失败') });
    } finally {
      setFormSaving(false);
    }
  };

  const sortFolder = async (
    node: GalleryTreeNode,
    direction: 'up' | 'down',
    siblings: GalleryTreeNode[],
  ) => {
    const index = siblings.findIndex((item) => item.id === node.id);
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= siblings.length) return;
    const ids = siblings.map((item) => item.id);
    [ids[index], ids[targetIndex]] = [ids[targetIndex], ids[index]];
    try {
      await apiPost('/setting/gallery/sort', { ids, type: isVideo ? 'video' : 'image' });
      Toast.success({ content: t('排序成功') });
      void loadTree();
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('排序失败') });
    }
  };

  const containsFolder = (nodes: GalleryTreeNode[], targetId: number): boolean =>
    nodes.some((node) => node.id === targetId || containsFolder(node.children, targetId));

  const deleteFolder = async (node: GalleryTreeNode, deleteMode: string) => {
    try {
      await apiPost(isVideo ? '/setting/galleryVideo/del' : '/setting/gallery/del', {
        id: node.id,
        deleteMode,
      });
      Toast.success({ content: t('删除成功') });
      if (galleryId === node.id || containsFolder(node.children, galleryId)) {
        setGalleryId(0);
        setPage(1);
      }
      void loadTree();
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
    }
  };

  const openDeleteFolder = (node: GalleryTreeNode) => {
    const choice = { mode: 'only_group' };
    confirmDelete({
      title: `${t('删除分组')}「${node.name}」`,
      content: (
        <div className="gp-delete-body">
          <RadioGroup
            defaultValue="only_group"
            onChange={(event) => {
              choice.mode = String(event.target.value);
            }}
          >
            <Radio value="only_group">
              <div className="gp-delete-option">
                <b>{t('仅删除分组(推荐)')}</b>
                <span>{t('仅删除分组，组内的素材会移出分组，仍可在全部列表中找到')}</span>
              </div>
            </Radio>
            <Radio value="group_and_files">
              <div className="gp-delete-option">
                <b>{t('删除分组及组内素材')}</b>
                <span>{t('分组及组内素材将会一并删除，删除不会对已使用图片的业务产生影响。')}</span>
              </div>
            </Radio>
          </RadioGroup>
        </div>
      ),
      onOk: () => deleteFolder(node, choice.mode),
    });
  };

  const confirmDeleteItem = (item: MediaItem) => {
    confirmDelete({
      title: t('确认删除该{type}吗?', { type: isVideo ? t('视频') : t('图片') }),
      onOk: async () => {
        try {
          await apiPost(
            isVideo ? '/setting/galleryVideoInfo/del' : '/setting/galleryPic/del',
            { id: idOf(item) },
          );
          Toast.success({ content: t('删除成功') });
          setSelected((current) => current.filter(entry => entry.url !== urlOf(item)));
          setReloadKey((key) => key + 1);
          void loadTree();
        } catch (error) {
          Toast.error({ content: error instanceof Error ? error.message : t('删除失败') });
        }
      },
    });
  };

  // 上传落点：默认当前选中文件夹；拖到某个文件夹行上则落该文件夹（原版 GalleryPicker 拖拽/上传均带 topGalleryId）
  const upload = async (files: FileList | null, targetGalleryId: number = galleryId) => {
    if (selectionOnly) return;
    if (!files?.length) return;
    if (isDemo()) {
      Toast.warning({ content: t('演示模式不支持上传图片') });
      return;
    }
    setUploading(true);
    try {
      const urls: string[] = [];
      const batch = imageUploadBatch(isVideo ? undefined : imageLimits);
      for (const file of Array.from(files)) {
        const url = await uploadGalleryFile(await batch.prepare(file), isVideo, targetGalleryId);
        if (url) urls.push(url);
      }
      if (urls.length) {
        setSelected((current) => {
          const uploaded = (url: string) => ({ url, thumb: isVideo ? '' : url, name: '' });
          if (!multiple) return [uploaded(urls[urls.length - 1])];
          const next = [...current];
          urls.forEach((url) => {
            if (next.length < (limit ?? Number.MAX_SAFE_INTEGER) && !next.some(entry => entry.url === url)) next.push(uploaded(url));
          });
          return next;
        });
        // 留在落点文件夹看新图，不跳回全部
        setGalleryId(targetGalleryId || 0);
        setPage(1);
        setReloadKey((key) => key + 1);
        void loadTree();
        Toast.success({ content: isVideo ? t('视频上传成功') : [t('图片上传成功'), batch.sizes()].filter(Boolean).join(' · ') });
      }
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('上传失败') });
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const findFolder = (nodes: GalleryTreeNode[], id: number): GalleryTreeNode | undefined => {
    for (const node of nodes) {
      if (node.id === id) return node;
      const hit = findFolder(node.children, id);
      if (hit) return hit;
    }
    return undefined;
  };

  const folderDropZone = (event: ReactDragEvent): 'before' | 'after' | 'inside' => {
    const rect = event.currentTarget.getBoundingClientRect();
    const ratio = (event.clientY - rect.top) / rect.height;
    if (ratio < 0.3) return 'before';
    if (ratio > 0.7) return 'after';
    return 'inside';
  };

  const moveFolder = async (
    target: GalleryTreeNode | null,
    siblings: GalleryTreeNode[],
    zone: 'before' | 'after' | 'inside',
  ) => {
    const sourceId = dragFolderId;
    const source = sourceId ? findFolder(tree, sourceId) : undefined;
    setDragFolderId(null);
    setDropHint(null);
    if (!sourceId || !source) return;
    if (target && target.id === sourceId) return;
    if (target && containsFolder(source.children, target.id)) {
      Toast.warning({ content: t('不能移动到自身或子分组') });
      return;
    }
    const parentId = target ? (zone === 'inside' ? target.id : target.parentId ?? 0) : 0;
    try {
      await apiPost(
        isVideo ? '/setting/galleryVideo/update' : '/setting/gallery/update',
        isVideo
          ? { id: sourceId, parentId, name: source.name }
          : { id: sourceId, parentId, galleryName: source.name },
      );
      const ids = (target ? siblings : tree).map((item) => item.id).filter((id) => id !== sourceId);
      if (target && zone !== 'inside') {
        const targetIndex = ids.indexOf(target.id);
        if (targetIndex >= 0) {
          ids.splice(zone === 'after' ? targetIndex + 1 : targetIndex, 0, sourceId);
          await apiPost('/setting/gallery/sort', { ids, type: isVideo ? 'video' : 'image' });
        }
      } else if (!target) {
        ids.push(sourceId);
        await apiPost('/setting/gallery/sort', { ids, type: isVideo ? 'video' : 'image' });
      }
      Toast.success({ content: t('移动成功') });
      if (parentId && !expandedIds.includes(parentId)) {
        setExpandedIds((current) => [...current, parentId]);
      }
      void loadTree();
      setReloadKey((key) => key + 1);
    } catch (error) {
      Toast.error({ content: error instanceof Error ? error.message : t('移动失败') });
    }
  };

  const folderRowDragProps = (node: GalleryTreeNode | null, siblings: GalleryTreeNode[]) => {
    const folderId = node ? node.id : 0;
    return {
      ...(node
        ? {
            draggable: true,
            onDragStart: (event: ReactDragEvent) => {
              setDragFolderId(node.id);
              event.stopPropagation();
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', String(node.id));
            },
          }
        : {}),
      onDragEnd: () => {
        setDragFolderId(null);
        setDropHint(null);
      },
      onDragOver: (event: ReactDragEvent) => {
        if (dragFolderId === null && dragId === null && event.dataTransfer.types.includes('Files')) {
          event.preventDefault();
          event.stopPropagation();
          if (selectionOnly) { event.dataTransfer.dropEffect = 'none'; return; }
          event.dataTransfer.dropEffect = 'copy';
          setDropFolderId(folderId);
        } else if (dragFolderId !== null) {
          if (dragFolderId === folderId) return;
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = 'move';
          setDropHint({ id: folderId, zone: folderDropZone(event) });
        } else if (dragId !== null) {
          event.preventDefault();
          event.dataTransfer.dropEffect = 'move';
          setDropFolderId(folderId);
        }
      },
      onDragLeave: () => {
        if (dragFolderId !== null) {
          setDropHint((current) => (current && current.id === folderId ? null : current));
        } else {
          setDropFolderId((current) => (current === folderId ? null : current));
        }
      },
      onDrop: (event: ReactDragEvent) => {
        if (dragFolderId === null && dragId === null && event.dataTransfer.files.length) {
          event.preventDefault();
          event.stopPropagation();
          setDropFolderId(null);
          void upload(event.dataTransfer.files, folderId);
        } else if (dragFolderId !== null) {
          event.preventDefault();
          event.stopPropagation();
          void moveFolder(node, siblings, folderDropZone(event));
        } else if (dragId !== null) {
          event.preventDefault();
          event.stopPropagation();
          void moveItemToFolder(folderId);
        }
      },
    };
  };

  const renderTree = (nodes: GalleryTreeNode[], depth = 0) =>
    nodes.map((node) => {
      const hasChildren = node.children.length > 0;
      const expanded = groupKeyword.trim() !== '' || expandedIds.includes(node.id);
      const active = galleryId === node.id;
      const hint = dropHint && dropHint.id === node.id ? ` is-drop-${dropHint.zone}` : '';
      const row = (
        <div
          className={`gp-tree-node${active ? ' is-active' : ''}${dropFolderId === node.id ? ' is-drop' : ''}${hint}`}
          style={{ paddingLeft: 10 + depth * 16 }}
          onClick={() => selectFolder(node.id)}
          title={node.name}
          {...folderRowDragProps(node, nodes)}
        >
          <span
            className={`gp-tree-arrow${hasChildren ? '' : ' is-leaf'}${expanded ? ' is-expanded' : ''}`}
            onClick={(event) => {
              event.stopPropagation();
              if (hasChildren && !groupKeyword.trim()) toggleExpand(node.id);
            }}
          />
          <button type="button" className="gp-tree-name" aria-pressed={active}>{node.name}</button>
          {node.count > 0 && <span className="gp-tree-count">{node.count}</span>}
          <span
            className="gp-tree-add"
            title={t('新建分组')}
            onClick={(event) => {
              event.stopPropagation();
              openCreateFolder(node.id);
            }}
          >
            +
          </span>
        </div>
      );
      return (
        <Fragment key={node.id}>
          <Dropdown
            trigger="contextMenu"
            position="bottomLeft"
            render={
              <Dropdown.Menu>
                <Dropdown.Item onClick={() => openCreateFolder(node.id)}>
                  {t('添加子分组')}
                </Dropdown.Item>
                <Dropdown.Item onClick={() => openRenameFolder(node)}>
                  {t('重命名')}
                </Dropdown.Item>
                <Dropdown.Item onClick={() => void sortFolder(node, 'up', nodes)}>
                  {t('上移')}
                </Dropdown.Item>
                <Dropdown.Item onClick={() => void sortFolder(node, 'down', nodes)}>
                  {t('下移')}
                </Dropdown.Item>
                <Dropdown.Item onClick={() => openDeleteFolder(node)}>
                  {t('删除')}
                </Dropdown.Item>
              </Dropdown.Menu>
            }
          >
            {row}
          </Dropdown>
          {hasChildren && expanded && renderTree(node.children, depth + 1)}
        </Fragment>
      );
    });

  return (
    <Modal
      className="gallery-picker-modal"
      title={isVideo ? t('从素材中心选择视频') : t('从素材中心选择图片')}
      visible={visible}
      width="min(1400px, 96vw)"
      centered
      bodyStyle={{ padding: 0 }}
      footer={
        <div className="gp-footer">
          <span className="gp-selected" role="status">
            {t('已选 {count} 项', { count: selected.length })}{capacity !== undefined && <b> / {capacity}</b>}
          </span>
          <div className="gp-footer-actions">
            <Button type="tertiary" theme="outline" onClick={onCancel}>{t('取消')}</Button>
            <Button
              theme="solid"
              type="primary"
              disabled={!selected.length || uploading}
              onClick={() => onConfirm(selected.map(entry => entry.url))}
            >
              {t('确定')}
            </Button>
          </div>
        </div>
      }
      onCancel={onCancel}
    >
      <div className="gp-layout" data-folders={foldersOpen || undefined}>
        <button type="button" className="gp-folder-toggle" aria-expanded={foldersOpen}
          onClick={() => setFoldersOpen(open => !open)}>
          <span>{selectedFolderName}</span>{foldersOpen ? t('收起') : t('切换分组')}
        </button>
        <aside className="gp-sidebar">
          <div className="gp-sidebar-head">
            <span className="gp-sidebar-title">{isVideo ? t('视频分组') : t('图片分组')}</span>
            <Input
              className="gp-group-search"
              size="small"
              prefix={<IconSearch />}
              value={groupKeyword}
              placeholder={t('搜索分组')}
              showClear
              onChange={setGroupKeyword}
            />
          </div>
          <div className="gp-tree">
            <div
              className={`gp-tree-node gp-tree-root${galleryId === 0 ? ' is-active' : ''}${dropFolderId === 0 ? ' is-drop' : ''}${dropHint && dropHint.id === 0 ? ' is-drop-inside' : ''}`}
              onClick={() => selectFolder(0)}
              {...folderRowDragProps(null, tree)}
            >
              <span className="gp-tree-arrow is-leaf" />
              <button type="button" className="gp-tree-name" aria-pressed={galleryId === 0}>{isVideo ? t('全部视频') : t('全部图片')}</button>
              <span
                className="gp-tree-add"
                title={t('新建分组')}
                onClick={(event) => {
                  event.stopPropagation();
                  openCreateFolder(0);
                }}
              >
                +
              </span>
            </div>
            {treeError && <Button type="tertiary" theme="borderless" size="small" onClick={loadTree}>{t('重试')}</Button>}
            {renderTree(visibleTree)}
          </div>
        </aside>
        <section className="gp-main">
          {!selectionOnly && imageLimits && !isVideo && <div style={{ padding: '8px 16px', fontSize: 13, color: 'var(--muted)' }}>
            {t('新上传的静态图片将按比例优化')} · {imageLimits.maxWidth} × {imageLimits.maxHeight} · {t('目标')} {imageLimits.targetBytes / 1024} KB
          </div>}
          <div className="gp-toolbar">
            {!selectionOnly && <>
              <Button
                type="primary"
                theme="solid"
                icon={isVideo ? <IconVideo /> : <IconGallery />}
                loading={uploading}
                onClick={() => fileRef.current?.click()}
              >
                {isVideo ? t('上传视频') : t('上传图片')}
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept={isVideo ? 'video/mp4' : 'image/*'}
                multiple={multiple}
                hidden
                onChange={(event) => void upload(event.target.files)}
              />
            </>}
            <Input
              className="gp-search"
              prefix={<IconSearch />}
              value={keyword}
              placeholder={isVideo ? t('视频名称') : t('图片名称')}
              showClear
              onChange={setKeyword}
              onEnterPress={() => applySearch(keyword)}
            />
            <span className="gp-folder-chip">{selectedFolderName}</span>
            <span className="gp-total">{total}</span>
          </div>
          <div
            ref={gridRef}
            aria-busy={loading}
            className={`gp-grid-wrap${fileDragOver ? ' is-file-dragover' : ''}`}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              if (selectionOnly) { event.dataTransfer.dropEffect = 'none'; return; }
              event.dataTransfer.dropEffect = 'copy';
              setFileDragOver(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node)) setFileDragOver(false);
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.files.length) return;
              event.preventDefault();
              setFileDragOver(false);
              void upload(event.dataTransfer.files, galleryId);
            }}
          >
            {fileDragOver ? (
              <div className="gp-drop-overlay">{t('松开上传到「{name}」', { name: selectedFolderName })}</div>
            ) : null}
            {loading ? (
              <div className="gp-grid">
                {Array.from({ length: SKELETON_COUNT }).map((_, index) => (
                  <div className="gp-skeleton" key={index} />
                ))}
              </div>
            ) : loadError ? (
              <EmptyState variant="error" description={loadError} onAction={() => setReloadKey(key => key + 1)} />
            ) : items.length ? (
              <div className="gp-grid">
                {items.map((item, index) => {
                  const url = urlOf(item);
                  const thumb = thumbOf(item);
                  const name = nameOf(item);
                  const position = selected.findIndex(entry => entry.url === url);
                  const isSelected = position >= 0;
                  return (
                    <Dropdown
                      key={`${item.id ?? item.picId ?? index}-${url}`}
                      trigger="contextMenu"
                      position="bottomLeft"
                      render={
                        <Dropdown.Menu>
                          <Dropdown.Item onClick={() => openRenameItem(item)}>
                            {t('重命名')}
                          </Dropdown.Item>
                          <Dropdown.Item onClick={() => confirmDeleteItem(item)}>
                            {t('删除')}
                          </Dropdown.Item>
                        </Dropdown.Menu>
                      }
                    >
                      <div
                        className={`gp-item${isVideo ? ' is-video' : ''}${isSelected ? ' is-selected' : ''}${dragId === idOf(item) ? ' is-dragging' : ''}`}
                        title={name}
                        role="button"
                        tabIndex={0}
                        aria-label={name || t('素材') + ' ' + (index + 1)}
                        aria-pressed={isSelected}
                        draggable
                        onKeyDown={event => {
                          if (!event.defaultPrevented && (event.key === 'Enter' || event.key === ' ')) {
                            event.preventDefault();
                            if (!event.repeat) toggleSelect(item);
                          }
                        }}
                        onClick={event => {
                          if (event.detail > 1) return;
                          beforeClick.current = selected.map(entry => entry.url);
                          toggleSelect(item);
                        }}
                        onDoubleClick={() => pickAndConfirm(item)}
                        onDragStart={(event) => {
                          const id = idOf(item);
                          if (!id) return;
                          setDragId(id);
                          event.dataTransfer.effectAllowed = 'move';
                          event.dataTransfer.setData('text/plain', String(id));
                        }}
                        onDragEnd={() => {
                          setDragId(null);
                          setDropFolderId(null);
                        }}
                      >
                        {thumb ? (
                          <img src={thumb} alt={name} loading="lazy" />
                        ) : (
                          <div className="gp-video-placeholder">
                            <IconVideo size="extra-large" />
                          </div>
                        )}
                        {isVideo && (
                          <span className="gp-play">
                            <IconPlayCircle size="large" />
                          </span>
                        )}
                        <span className="gp-item-check">{isSelected ? (multiple ? position + 1 : <IconTick />) : null}</span>
                        {name && <span className="gp-name">{name}</span>}
                      </div>
                    </Dropdown>
                  );
                })}
              </div>
            ) : (
              search ? <EmptyState variant="filtered" onAction={() => { setKeyword(''); applySearch(''); }} />
                : <EmptyState title={t('暂无素材')} />
            )}
          </div>
          <div className="gp-tray">
              <div className="gp-tray-list">
                {selected.length === 0 && (
                  <span className="gp-tray-empty">{multiple ? t('按选择顺序添加，可跨页选择') : t('请选择一项素材')}</span>
                )}
                {selected.map(({ url, thumb, name }, index) => {
                  return (
                    <div className="gp-tray-item" key={url}>
                      {thumb ? <img src={thumb} alt="" /> : <span className="gp-tray-video"><IconVideo /></span>}
                      <button
                        type="button"
                        aria-label={t('移除') + ' ' + (name || index + 1)}
                        onClick={() => setSelected((current) => current.filter(item => item.url !== url))}
                      >
                        <IconClose size="small" />
                      </button>
                    </div>
                  );
                })}
              </div>
              {selected.length > 0 && (
                <button type="button" className="gp-tray-clear" onClick={() => setSelected([])}>
                  {t('清空')}
                </button>
              )}
          </div>
          {total > PAGE_SIZE && (
            <div className="gp-pagination">
              <ListPager total={total} pageSize={PAGE_SIZE} page={page} onChange={setPage} />
            </div>
          )}
        </section>
      </div>
      <Modal
        title={
          formMode === 'create'
            ? t('新建分组')
            : formMode === 'renameFolder'
              ? t('重命名分组')
              : t('重命名')
        }
        visible={formOpen}
        width="min(420px, 94vw)"
        confirmLoading={formSaving}
        okText={t('确定')}
        onOk={submitForm}
        onCancel={() => setFormOpen(false)}
      >
        <div className="gp-form">
          <label>
            {formMode !== 'renameItem'
              ? t('分组名称')
              : isVideo
                ? t('视频名称')
                : t('图片名称')}
          </label>
          <Input
            value={formName}
            maxLength={40}
            placeholder={
              formMode !== 'renameItem'
                ? t('请输入分组名称')
                : isVideo
                  ? t('请输入视频名称')
                  : t('请输入图片名称')
            }
            onChange={setFormName}
            onEnterPress={submitForm}
          />
        </div>
      </Modal>
    </Modal>
  );
}
