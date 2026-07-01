import { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Play } from '../components/icons';
import { gameAPI } from '../api';
import { ProcessingStatus, User } from '../types';
import { buildBrowserOssClientOptions } from '../utils/ossClientOptions';
import { validatePlayInstructions } from '../utils/gamePresentation';
import { createClientRequestId } from '../utils/clientRequestId';
import { validateWebGLZipFile } from '../utils/webglZipPreflight';

interface UploadPageProps {
  user: User | null;
}

const MAX_ZIP_SIZE = 4 * 1024 * 1024 * 1024;
const categories = ['动作', '冒险', '解谜', '射击', '竞技', '模拟', '休闲', '其他'];

const formatSize = (value: number) => {
  if (value >= 1024 * 1024 * 1024) return `${(value / 1024 / 1024 / 1024).toFixed(2)}GB`;
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(1)}MB`;
  return `${Math.ceil(value / 1024)}KB`;
};

const sleep = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

export function UploadPage({ user }: UploadPageProps) {
  const navigate = useNavigate();
  const [title, setTitle] = useState('');
  const [authorName, setAuthorName] = useState(user?.name || '');
  const [category, setCategory] = useState('');
  const [description, setDescription] = useState('');
  const [playInstructions, setPlayInstructions] = useState('');
  const [icon, setIcon] = useState<File | null>(null);
  const [zip, setZip] = useState<File | null>(null);
  const [gameId, setGameId] = useState<number | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus | null>(null);
  const [phase, setPhase] = useState('等待上传');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const uploadRequestId = useRef<string | null>(null);

  const readyToPreview = processingStatus?.status === 'preheat';
  const previewUrl = useMemo(() => (gameId ? `/game/preheat/${gameId}` : '/'), [gameId]);

  const validate = () => {
    if (!user) return '请先登录后再上传游戏';
    if (!title.trim()) return '请填写游戏名称';
    if (!authorName.trim()) return '请填写团队名';
    if (!category) return '请选择游戏分类';
    const instructionsError = validatePlayInstructions(playInstructions);
    if (instructionsError) return instructionsError;
    if (!zip) return '请上传 Unity WebGL ZIP 包';
    if (!zip.name.toLowerCase().endsWith('.zip')) return 'WebGL 文件必须是 .zip 格式';
    if (zip.size > MAX_ZIP_SIZE) return 'ZIP 文件不能超过 4GB';
    return '';
  };

  const pollProcessingStatus = async (id: number) => {
    for (;;) {
      const response = await gameAPI.getProcessingStatus(id);
      setProcessingStatus(response.data);
      setPhase(response.data.status === 'processing' ? '服务器正在自动解压和校验' : '处理完成，等待老师发布');
      if (response.data.status === 'preheat' || response.data.status === 'failed') {
        if (response.data.status === 'failed') {
          setError(response.data.error_message || 'WebGL ZIP 处理失败');
          setPhase('处理失败');
        }
        return response.data;
      }
      await sleep(2500);
    }
  };

  const uploadViaOss = async (id: number, file: File) => {
    const clientRequestId = uploadRequestId.current || createClientRequestId();
    uploadRequestId.current = clientRequestId;
    setPhase('获取 OSS 上传凭证');
    const session = await gameAPI.createUploadSession(id, {
      fileName: file.name,
      fileSize: file.size,
      clientRequestId,
    });

    setPhase('上传 ZIP 到 OSS');
    const { default: OSS } = await import('ali-oss');
    const client = new OSS(
      buildBrowserOssClientOptions(session.data, async () => {
        const refreshed = await gameAPI.createUploadSession(id, {
          fileName: file.name,
          fileSize: file.size,
          clientRequestId,
        });
        return {
          accessKeyId: refreshed.data.credentials.accessKeyId,
          accessKeySecret: refreshed.data.credentials.accessKeySecret,
          stsToken: refreshed.data.credentials.securityToken,
        };
      })
    );

    await client.multipartUpload(session.data.objectKey, file, {
      parallel: 4,
      partSize: 5 * 1024 * 1024,
      progress: (progress: number) => setUploadProgress(Math.round(progress * 100)),
    });

    setPhase('通知服务器自动解压');
    await gameAPI.completeUpload(id, {
      uploadSessionId: session.data.uploadSessionId,
      clientRequestId,
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!zip) return;

    setSubmitting(true);
    setError('');
    setUploadProgress(0);
    setProcessingStatus(null);
    setPhase('检查 ZIP 结构');
    const preflight = await validateWebGLZipFile(zip);
    if (!preflight.ok) {
      setError(preflight.error);
      setPhase('等待重新选择 ZIP');
      setSubmitting(false);
      return;
    }

    let id = gameId;
    try {
      if (id === null) {
        setPhase('创建游戏记录');
        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('author_display_name', authorName.trim());
        formData.append('category', category);
        formData.append('description', description.trim());
        formData.append('play_instructions', playInstructions.trim());
        if (icon) formData.append('icon', icon);
        const created = await gameAPI.createGame(formData);
        id = created.data.id;
        setGameId(id);
      }

      await uploadViaOss(id, zip);
      await pollProcessingStatus(id);
      uploadRequestId.current = null;
    } catch (uploadError: any) {
      const detail = uploadError?.response?.data?.error || uploadError?.message || '上传失败';
      setError(id === null
        ? detail
        : `${detail}。游戏资料已保存，请不要重复创建；保留本页面并重新选择 ZIP 后点击“重试上传”。`);
      setPhase('等待重试上传');
    } finally {
      setSubmitting(false);
    }
  };

  const displayedProgress = processingStatus?.status === 'processing'
    ? processingStatus.progress
    : uploadProgress;

  return (
    <div className="min-h-screen bg-gray-50 pt-20 pb-10">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        <button onClick={() => navigate('/')} className="flex items-center space-x-2 text-gray-600 hover:text-primary-600 mb-6 transition-colors">
          <ArrowLeft className="w-5 h-5" />
          <span>返回首页</span>
        </button>

        <div className="bg-white rounded-xl shadow-lg overflow-hidden">
          <div className="p-6 border-b border-gray-200">
            <h1 className="text-2xl font-bold text-gray-800">上传 Unity WebGL 游戏</h1>
            <p className="text-sm text-gray-500 mt-2">填写作品信息并上传 Unity WebGL Build 导出的 ZIP，服务器会自动校验和处理。</p>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <label className="block">
                <span className="block text-sm font-medium text-gray-700 mb-2">游戏名称</span>
                <input value={title} onChange={(event) => setTitle(event.target.value)} disabled={submitting} className="w-full px-4 py-3 border border-gray-300 rounded-lg" placeholder="例如：迷宫逃脱" />
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-gray-700 mb-2">团队名</span>
                <input value={authorName} onChange={(event) => setAuthorName(event.target.value)} disabled={submitting} className="w-full px-4 py-3 border border-gray-300 rounded-lg" placeholder="填写展示在作品页的团队名称" />
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-gray-700 mb-2">分类</span>
                <select value={category} onChange={(event) => setCategory(event.target.value)} disabled={submitting} className="w-full px-4 py-3 border border-gray-300 rounded-lg">
                  <option value="">请选择分类</option>
                  {categories.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
              </label>

              <label className="block">
                <span className="block text-sm font-medium text-gray-700 mb-2">游戏封面</span>
                <input type="file" accept="image/png,image/jpeg,image/gif" disabled={submitting} onChange={(event) => setIcon(event.target.files?.[0] || null)} className="w-full text-sm text-gray-600" />
              </label>
            </div>

            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-2">游戏简介</span>
              <textarea value={description} onChange={(event) => setDescription(event.target.value)} disabled={submitting} rows={4} className="w-full px-4 py-3 border border-gray-300 rounded-lg resize-none" placeholder="简单介绍玩法、操作方式或亮点" />
            </label>

            <label className="block">
              <span className="flex items-center justify-between text-sm font-medium text-gray-700 mb-2">
                <span>操作玩法（必填）</span>
                <span className="font-normal text-gray-400">{playInstructions.trim().length}/2000</span>
              </span>
              <textarea
                value={playInstructions}
                onChange={(event) => setPlayInstructions(event.target.value)}
                disabled={submitting}
                rows={5}
                maxLength={2000}
                className="w-full px-4 py-3 border border-gray-300 rounded-lg resize-y"
                placeholder={'WASD：移动角色\n鼠标左键：攻击或交互\n说明通关目标和重要按钮'}
              />
              <span className="mt-2 block text-xs text-gray-500">这段文字会原样显示在详情页“如何游玩”区域。</span>
            </label>

            <label className="block">
              <span className="block text-sm font-medium text-gray-700 mb-2">WebGL ZIP（必填，最大 4GB）</span>
              <input type="file" accept=".zip,application/zip,application/x-zip-compressed" disabled={submitting} onChange={(event) => setZip(event.target.files?.[0] || null)} className="w-full text-sm text-gray-600" />
              {zip && <span className="block text-xs text-gray-500 mt-2">{zip.name} - {formatSize(zip.size)}</span>}
            </label>

            <div className="rounded-lg border border-gray-200 bg-gray-50 p-4">
              <div className="flex items-center justify-between text-sm mb-2">
                <span className="font-medium text-gray-700">{phase}</span>
                <span className="text-gray-500">{displayedProgress > 0 ? `${displayedProgress}%` : ''}</span>
              </div>
              <div className="h-2 bg-gray-200 rounded-full overflow-hidden">
                <div className="h-full bg-primary-500 transition-all" style={{ width: `${displayedProgress}%` }} />
              </div>
            </div>

            {error && <div className="p-4 rounded-lg bg-red-50 text-red-700 text-sm">{error}</div>}

            <div className="flex flex-col sm:flex-row gap-3">
              <button type="submit" disabled={submitting} className="flex-1 py-3 bg-primary-500 text-white rounded-lg font-medium hover:bg-primary-600 disabled:opacity-50 disabled:cursor-not-allowed">
                {submitting ? '上传处理中...' : gameId ? '重试上传' : '开始上传'}
              </button>
              {readyToPreview && (
                <button type="button" onClick={() => navigate(previewUrl)} className="flex items-center justify-center space-x-2 flex-1 py-3 border border-gray-300 rounded-lg font-medium text-gray-700 hover:bg-gray-50">
                  <Play className="w-5 h-5" />
                  <span>查看待发布页面</span>
                </button>
              )}
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
