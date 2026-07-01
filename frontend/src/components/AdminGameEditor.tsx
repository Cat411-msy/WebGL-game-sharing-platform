import { useState } from 'react';
import { Game } from '../types';

const MAX_COVER_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_COVER_IMAGE_MB = Math.ceil(MAX_COVER_IMAGE_BYTES / 1024 / 1024);

interface AdminGameEditorProps {
  game: Game;
  saving: boolean;
  onClose: () => void;
  onSave: (formData: FormData) => Promise<void>;
}

export function AdminGameEditor({ game, saving, onClose, onSave }: AdminGameEditorProps) {
  const [title, setTitle] = useState(game.title);
  const [category, setCategory] = useState(game.category);
  const [teamName, setTeamName] = useState(game.author_display_name || game.author_name || '');
  const [description, setDescription] = useState(game.description || '');
  const [instructions, setInstructions] = useState(game.play_instructions || '');
  const [icon, setIcon] = useState<File | null>(null);
  const [iconError, setIconError] = useState('');

  const handleIconChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] || null;
    if (file && file.size > MAX_COVER_IMAGE_BYTES) {
      setIcon(null);
      setIconError(`封面图片不能超过 ${MAX_COVER_IMAGE_MB}MB`);
      event.currentTarget.value = '';
      return;
    }
    setIconError('');
    setIcon(file);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (iconError) return;
    const formData = new FormData();
    formData.append('title', title.trim());
    formData.append('category', category.trim());
    formData.append('author_display_name', teamName.trim());
    formData.append('description', description.trim());
    formData.append('play_instructions', instructions.trim());
    if (icon) formData.append('icon', icon);
    await onSave(formData);
  };

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-slate-950/50 p-4">
      <form role="dialog" aria-label="编辑游戏" onSubmit={submit} className="max-h-[90vh] w-full max-w-2xl space-y-4 overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="text-xl font-bold text-slate-900">编辑游戏</h2>
        <label className="block text-sm font-medium">游戏名称<input required value={title} onChange={(e) => setTitle(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
        <label className="block text-sm font-medium">分类<input required value={category} onChange={(e) => setCategory(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
        <label className="block text-sm font-medium">团队名<input required value={teamName} onChange={(e) => setTeamName(e.target.value)} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
        <label className="block text-sm font-medium">游戏简介<textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
        <label className="block text-sm font-medium">操作玩法<textarea required minLength={10} maxLength={2000} value={instructions} onChange={(e) => setInstructions(e.target.value)} rows={5} className="mt-1 w-full rounded-lg border px-3 py-2" /></label>
        <label className="block text-sm font-medium">更换封面（可选）<input type="file" accept="image/png,image/jpeg,image/gif" onChange={handleIconChange} className="mt-1 block w-full" /></label>
        {iconError && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{iconError}</div>}
        <div className="flex justify-end gap-3">
          <button type="button" onClick={onClose} className="rounded-lg border px-4 py-2">取消</button>
          <button disabled={saving} className="rounded-lg bg-primary-500 px-4 py-2 text-white disabled:opacity-50">{saving ? '保存中...' : '保存修改'}</button>
        </div>
      </form>
    </div>
  );
}
