import React, { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, Film, UploadCloud, X, Check, AlertCircle } from 'lucide-react';
import { humanSize, uploadFile } from '../lib/api.js';
import { cn, toast } from './ui.jsx';

export const KIND_ICON = { image: ImageIcon, video: Film, file: FileText };
export const KIND_LABEL = { image: '图片', video: '视频', file: '文件' };

const MIME_GROUPS = {
  image: (t) => t.startsWith('image/'),
  video: (t) => t.startsWith('video/'),
  file: () => true,
};

export function fileIcon(kind) {
  return KIND_ICON[kind] || FileText;
}

/** 上传区：支持多文件、进度、校验（前端提示 + 服务端强校验） */
export function Uploader({ taskId, ticket, allowedTypes = ['file', 'image', 'video'], maxSizeMB = 200, onUploaded, disabled, hint }) {
  const inputRef = useRef(null);
  const [dragging, setDragging] = useState(false);
  const [queue, setQueue] = useState([]);

  const validate = (file) => {
    const type = file.type || '';
    const ext = String(file.name).split('.').pop()?.toLowerCase() || '';
    const okType = allowedTypes.some((group) => {
      if (group === 'file') return true;
      if (group === 'image') return MIME_GROUPS.image(type) || ['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext);
      if (group === 'video') return MIME_GROUPS.video(type) || ['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(ext);
      return false;
    });
    if (!okType) return '本任务不允许上传该类型文件';
    if (file.size > maxSizeMB * 1024 * 1024) return `文件超过 ${maxSizeMB}MB 上限`;
    if (file.size === 0) return '文件内容为空';
    return null;
  };

  const handleFiles = async (fileList) => {
    const files = Array.from(fileList || []);
    if (!files.length) return;
    for (const file of files) {
      const error = validate(file);
      if (error) {
        toast.error(`${file.name}：${error}`);
        continue;
      }
      const item = { key: `${file.name}-${file.size}-${Math.random()}`, name: file.name, size: file.size, progress: 0, status: 'uploading' };
      setQueue((prev) => [...prev, item]);
      try {
        const uploaded = await uploadFile(file, {
          taskId,
          ticket,
          onProgress: (p) => setQueue((prev) => prev.map((q) => (q.key === item.key ? { ...q, progress: p } : q))),
        });
        setQueue((prev) => prev.map((q) => (q.key === item.key ? { ...q, progress: 1, status: 'done', file: uploaded } : q)));
        onUploaded?.(uploaded, item.key);
      } catch (err) {
        setQueue((prev) => prev.map((q) => (q.key === item.key ? { ...q, status: 'error', error: err.message } : q)));
        toast.error(`${file.name}：${err.message}`);
      }
    }
  };

  const remove = (item) => setQueue((prev) => prev.filter((q) => q.key !== item.key));
  const uploading = queue.some((q) => q.status === 'uploading');

  return (
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) handleFiles(e.dataTransfer.files);
        }}
        onClick={() => !disabled && inputRef.current?.click()}
        className={cn(
          'flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed px-5 py-7 text-center transition',
          dragging ? 'border-ink-900 bg-ink-50' : 'border-ink-300 bg-white hover:border-ink-500',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <span className="mb-2 flex h-9 w-9 items-center justify-center rounded-full border border-ink-200 bg-ink-50 text-ink-600">
          <UploadCloud size={17} />
        </span>
        <p className="text-[13px] font-medium text-ink-800">点击选择文件，或拖拽到此处</p>
        <p className="mt-1 text-[11px] text-ink-400">
          {allowedTypes.map((t) => KIND_LABEL[t]).join(' / ')} · 单文件最大 {maxSizeMB}MB · 支持分片续传
        </p>
        {hint ? <p className="mt-1 text-[11px] text-ink-400">{hint}</p> : null}
        <input
          ref={inputRef}
          type="file"
          multiple
          className="hidden"
          disabled={disabled}
          onChange={(e) => {
            handleFiles(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {queue.length ? (
        <ul className="mt-3 space-y-2">
          {queue.map((item) => {
            const Icon = item.status === 'done' ? Check : item.status === 'error' ? AlertCircle : UploadCloud;
            return (
              <li key={item.key} className="rounded-lg border border-ink-200 bg-white px-3 py-2">
                <div className="flex items-center gap-2">
                  <Icon size={14} className={cn(item.status === 'error' ? 'text-ink-900' : 'text-ink-500')} />
                  <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-800">{item.name}</span>
                  <span className="tabular text-[11px] text-ink-400">{humanSize(item.size)}</span>
                  {item.status !== 'uploading' ? (
                    <button onClick={() => remove(item)} className="text-ink-300 hover:text-ink-900" title="移除">
                      <X size={13} />
                    </button>
                  ) : (
                    <span className="tabular text-[11px] text-ink-500">{Math.round(item.progress * 100)}%</span>
                  )}
                </div>
                {item.status === 'uploading' ? (
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-ink-100">
                    <div className="h-full rounded-full bg-ink-800 transition-all" style={{ width: `${item.progress * 100}%` }} />
                  </div>
                ) : null}
                {item.status === 'error' ? <p className="mt-1 text-[11px] text-ink-700">{item.error}</p> : null}
              </li>
            );
          })}
        </ul>
      ) : null}
      {uploading ? <p className="mt-2 text-[11px] text-ink-400">正在上传，请勿关闭页面…</p> : null}
    </div>
  );
}

/** 已提交文件列表（可下载） */
export function FileList({ files = [], onPreview }) {
  if (!files.length) return <p className="text-[12px] text-ink-400">没有附件</p>;
  return (
    <ul className="space-y-1.5">
      {files.map((file) => {
        const Icon = fileIcon(file.kind);
        return (
          <li key={file.id} className="flex items-center gap-2 rounded-lg border border-ink-200 bg-white px-2.5 py-1.5">
            <Icon size={14} className="shrink-0 text-ink-400" />
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-ink-800">{file.name}</span>
            <span className="tabular shrink-0 text-[11px] text-ink-400">{humanSize(file.size)}</span>
            {file.kind === 'image' && onPreview ? (
              <button onClick={() => onPreview(file)} className="shrink-0 text-[11px] text-ink-500 hover:text-ink-900">
                预览
              </button>
            ) : null}
            <a
              href={`/api/files/${file.id}`}
              className="shrink-0 text-[11px] text-ink-500 hover:text-ink-900"
              target="_blank"
              rel="noreferrer"
            >
              下载
            </a>
          </li>
        );
      })}
    </ul>
  );
}
