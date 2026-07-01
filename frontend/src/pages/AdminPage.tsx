import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Download, Eye, Star, Users } from '../components/icons';
import { adminUserAPI, gameAPI, ratingAPI } from '../api';
import { mockPreheatGames, mockPublishedGames } from '../api/mock';
import { CreateTeacherInput, Game, TeacherAccount, User, UserStatus } from '../types';
import { AdminGameEditor } from '../components/AdminGameEditor';

interface AdminPageProps {
  user: User | null;
  useMock?: boolean;
}

type AdminTab = 'all' | 'processing' | 'failed' | 'preheat' | 'published';

const statusLabel: Record<Game['status'], string> = {
  draft: '草稿',
  uploading: '上传中',
  processing: '处理中',
  preheat: '待审核',
  published: '已上线',
  failed: '失败',
  offline: '已下线',
  deleting: '删除中',
};

const statusClass: Record<Game['status'], string> = {
  draft: 'bg-gray-100 text-gray-700',
  uploading: 'bg-blue-100 text-blue-700',
  processing: 'bg-blue-100 text-blue-700',
  preheat: 'bg-yellow-100 text-yellow-700',
  published: 'bg-green-100 text-green-700',
  failed: 'bg-red-100 text-red-700',
  offline: 'bg-gray-100 text-gray-500',
  deleting: 'bg-red-100 text-red-700',
};

const emptyTeacherForm: CreateTeacherInput = {
  student_id: '',
  name: '',
  password: '',
};

const getActionErrorMessage = (actionError: any, fallback: string) => {
  const error = actionError?.response?.data?.error;
  if (typeof error === 'string') return error;
  if (error && typeof error.message === 'string') return error.message;
  if (typeof actionError?.message === 'string') return actionError.message;
  return fallback;
};

export function AdminPage({ user, useMock = false }: AdminPageProps) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [games, setGames] = useState<Game[]>([]);
  const [loading, setLoading] = useState(true);
  const [publishingId, setPublishingId] = useState<number | null>(null);
  const [busyGameId, setBusyGameId] = useState<number | null>(null);
  const [editingGame, setEditingGame] = useState<Game | null>(null);
  const [activeTab, setActiveTab] = useState<AdminTab>('all');
  const [teacherForm, setTeacherForm] = useState(emptyTeacherForm);
  const [teachers, setTeachers] = useState<TeacherAccount[]>([]);
  const [teachersLoading, setTeachersLoading] = useState(false);
  const [resetPasswords, setResetPasswords] = useState<Record<number, string>>({});
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const section = searchParams.get('section') === 'teachers' ? 'teachers' : 'games';
  const isSuperadmin = user?.role === 'superadmin';

  const loadGames = async () => {
    setLoading(true);
    try {
      const response = useMock
        ? { data: [...mockPreheatGames, ...mockPublishedGames] }
        : await gameAPI.getAdminGames();
      if (!useMock && response.data.some((game) => game.status === 'deleting')) {
        await gameAPI.clearDeletingAdminGames();
        const refreshed = await gameAPI.getAdminGames();
        setGames(refreshed.data);
      } else {
        setGames(response.data);
      }
    } catch {
      setError('获取游戏列表失败');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user && ['teacher', 'superadmin'].includes(user.role)) {
      void loadGames();
    }
  }, [user, useMock]);

  useEffect(() => {
    if (!isSuperadmin || section !== 'teachers') return;

    const loadTeachers = async () => {
      setTeachersLoading(true);
      try {
        const response = await adminUserAPI.listTeachers();
        setTeachers(response.data.teachers);
      } catch {
        setError('获取教师账号列表失败');
      } finally {
        setTeachersLoading(false);
      }
    };

    void loadTeachers();
  }, [isSuperadmin, section]);

  const counts = useMemo(() => ({
    preheat: games.filter((game) => game.status === 'preheat').length,
    published: games.filter((game) => game.status === 'published').length,
    processing: games.filter((game) => ['uploading', 'processing'].includes(game.status)).length,
    failed: games.filter((game) => game.status === 'failed').length,
  }), [games]);

  const visibleGames = games.filter((game) => {
    if (activeTab === 'all') return true;
    if (activeTab === 'processing') return ['uploading', 'processing'].includes(game.status);
    return game.status === activeTab;
  });

  const handlePublish = async (gameId: number) => {
    if (!window.confirm('确认该作品已完成审核并发布？')) return;
    setPublishingId(gameId);
    try {
      if (useMock) {
        setGames((current) => current.map((game) => (
          game.id === gameId ? { ...game, status: 'published' } : game
        )));
      } else {
        const response = await gameAPI.publishGamesBatch([gameId]);
        if (response.data.failed.length) {
          setError(response.data.failed.map((item) => item.error).join('；'));
        } else {
          await loadGames();
        }
      }
    } catch {
      setError('发布失败');
    } finally {
      setPublishingId(null);
    }
  };

  const handleExport = async (gameId?: number) => {
    try {
      const response = await ratingAPI.exportRatings(gameId);
      const url = URL.createObjectURL(new Blob([response.data], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = gameId ? `游戏评分_${gameId}.xlsx` : '游戏评分汇总.xlsx';
      anchor.click();
      URL.revokeObjectURL(url);
    } catch {
      setError('导出失败');
    }
  };

  const saveGame = async (formData: FormData) => {
    if (!editingGame) return;
    setBusyGameId(editingGame.id);
    try {
      await gameAPI.updateAdminGame(editingGame.id, formData);
      setEditingGame(null);
      await loadGames();
    } catch (actionError: any) {
      setError(getActionErrorMessage(actionError, '更新游戏失败'));
    } finally {
      setBusyGameId(null);
    }
  };

  const offlineGame = async (game: Game) => {
    if (!window.confirm(`确认下架《${game.title}》？下架后不提供恢复入口。`)) return;
    setBusyGameId(game.id);
    try {
      await gameAPI.offlineAdminGame(game.id);
      setGames((current) => current.map((item) => item.id === game.id ? { ...item, status: 'offline' } : item));
    } catch (actionError: any) {
      setError(getActionErrorMessage(actionError, '下架游戏失败'));
    } finally {
      setBusyGameId(null);
    }
  };

  const permanentlyDeleteGame = async (game: Game) => {
    if (!window.confirm(`永久删除《${game.title}》？游戏文件、评价和全部关联数据都将被清除。`)) return;
    setBusyGameId(game.id);
    try {
      await gameAPI.deleteAdminGame(game.id);
      await loadGames();
    } catch (actionError: any) {
      setError(getActionErrorMessage(actionError, '永久删除失败，游戏已保持下架状态，可稍后重试'));
      await loadGames();
    } finally {
      setBusyGameId(null);
    }
  };

  const handleCreateTeacher = async (event: React.FormEvent) => {
    event.preventDefault();
    setError('');
    setMessage('');
    if (teacherForm.password.length < 6) {
      setError('临时密码至少需要 6 个字符');
      return;
    }
    try {
      const response = await adminUserAPI.createTeacher(teacherForm);
      setTeachers((current) => [response.data.user, ...current]);
      setTeacherForm(emptyTeacherForm);
      setMessage('教师账号创建成功，首次登录必须修改密码');
    } catch {
      setError('创建教师失败，请检查账号是否重复');
    }
  };

  const handleStatus = async (teacher: TeacherAccount, status: UserStatus) => {
    setError('');
    await adminUserAPI.updateUserStatus(teacher.id, status);
    setTeachers((current) => current.map((item) => (
      item.id === teacher.id ? { ...item, status } : item
    )));
  };

  const handleResetPassword = async (teacher: TeacherAccount) => {
    const temporaryPassword = resetPasswords[teacher.id] || '';
    if (temporaryPassword.length < 6) {
      setError('重置临时密码至少需要 6 个字符');
      return;
    }
    await adminUserAPI.resetUserPassword(teacher.id, temporaryPassword);
    setResetPasswords((current) => ({ ...current, [teacher.id]: '' }));
    setMessage(`已重置 ${teacher.name} 的密码，旧会话将失效`);
  };

  if (!user || !['teacher', 'superadmin'].includes(user.role)) return null;

  return (
    <div className="min-h-screen bg-gray-50 pt-20 pb-10">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap justify-between items-center gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-bold text-gray-800 mb-2">
              {isSuperadmin ? '超级管理员后台' : '教师审核后台'}
            </h1>
            <p className="text-gray-600">审核学生作品、发布游戏并查看互评数据</p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setSearchParams({})}
              className={`px-4 py-2 rounded-lg ${section === 'games' ? 'bg-primary-500 text-white' : 'bg-white text-gray-600'}`}
            >
              作品审核
            </button>
            {isSuperadmin && (
              <button
                onClick={() => setSearchParams({ section: 'teachers' })}
                className={`px-4 py-2 rounded-lg ${section === 'teachers' ? 'bg-primary-500 text-white' : 'bg-white text-gray-600'}`}
              >
                教师管理
              </button>
            )}
          </div>
        </div>

        {error && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded-lg">{error}</div>}
        {message && <div className="mb-4 p-3 bg-green-50 text-green-700 rounded-lg">{message}</div>}

        {section === 'teachers' && isSuperadmin ? (
          <div className="space-y-6">
            <form onSubmit={handleCreateTeacher} className="bg-white rounded-xl shadow-lg p-6">
              <h2 className="text-xl font-semibold text-gray-800 mb-4">创建教师账号</h2>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="text-sm font-medium text-gray-700">
                  教师账号
                  <input
                    value={teacherForm.student_id}
                    onChange={(event) => setTeacherForm({ ...teacherForm, student_id: event.target.value })}
                    className="mt-1 w-full px-3 py-2 border rounded-lg"
                    required
                  />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  教师姓名
                  <input
                    value={teacherForm.name}
                    onChange={(event) => setTeacherForm({ ...teacherForm, name: event.target.value })}
                    className="mt-1 w-full px-3 py-2 border rounded-lg"
                    required
                  />
                </label>
                <label className="text-sm font-medium text-gray-700">
                  临时密码
                  <input
                    type="password"
                    value={teacherForm.password}
                    onChange={(event) => setTeacherForm({ ...teacherForm, password: event.target.value })}
                    className="mt-1 w-full px-3 py-2 border rounded-lg"
                    required
                  />
                </label>
              </div>
              <button className="mt-4 px-5 py-2 bg-primary-500 text-white rounded-lg hover:bg-primary-600">
                创建教师
              </button>
            </form>

            <div className="bg-white rounded-xl shadow-lg overflow-hidden">
              <div className="px-6 py-4 border-b">
                <h2 className="text-xl font-semibold text-gray-800">教师账号列表</h2>
              </div>
              {teachersLoading ? (
                <div className="p-10 text-center text-gray-400">正在加载教师账号...</div>
              ) : teachers.length === 0 ? (
                <div className="p-10 text-center text-gray-400">暂无教师账号</div>
              ) : teachers.map((teacher) => (
                <div key={teacher.id} className="p-6 border-b last:border-b-0">
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="font-semibold text-gray-800">{teacher.name}</div>
                      <div className="text-sm text-gray-500">{teacher.studentId} · ID {teacher.id}</div>
                      <span className={`inline-block mt-2 px-2 py-1 rounded-full text-xs ${
                        teacher.status === 'active' ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-600'
                      }`}>
                        {teacher.status === 'active' ? '已启用' : '已禁用'}
                      </span>
                    </div>
                    <button
                      onClick={() => void handleStatus(teacher, teacher.status === 'active' ? 'disabled' : 'active')}
                      className="px-3 py-2 bg-gray-100 text-gray-700 rounded-lg hover:bg-gray-200"
                    >
                      {teacher.status === 'active' ? '禁用' : '启用'}
                    </button>
                  </div>
                  <div className="mt-4 flex flex-wrap gap-2 items-end">
                    <label className="text-sm font-medium text-gray-700 flex-1 min-w-64">
                      重置临时密码
                      <input
                        type="password"
                        value={resetPasswords[teacher.id] || ''}
                        onChange={(event) => setResetPasswords({
                          ...resetPasswords,
                          [teacher.id]: event.target.value,
                        })}
                        className="mt-1 w-full px-3 py-2 border rounded-lg"
                      />
                    </label>
                    <button
                      onClick={() => void handleResetPassword(teacher)}
                      className="px-4 py-2 bg-blue-500 text-white rounded-lg hover:bg-blue-600"
                    >
                      重置密码
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap justify-between gap-3 mb-6">
              <div className="flex flex-wrap gap-3">
                {([
                  ['all', `全部 (${games.length})`],
                  ['processing', `处理中 (${counts.processing})`],
                  ['failed', `失败 (${counts.failed})`],
                  ['preheat', `待审核 (${counts.preheat})`],
                  ['published', `已上线 (${counts.published})`],
                ] as Array<[AdminTab, string]>).map(([tab, label]) => (
                  <button
                    key={tab}
                    onClick={() => setActiveTab(tab)}
                    className={`px-4 py-2 rounded-lg font-medium ${
                      activeTab === tab ? 'bg-primary-500 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <button
                onClick={() => void handleExport()}
                className="flex items-center gap-2 px-4 py-2 bg-green-500 text-white rounded-lg hover:bg-green-600"
              >
                <Download className="w-5 h-5" />
                导出全部评分
              </button>
            </div>

            <div className="bg-white rounded-xl shadow-lg overflow-x-auto">
              {loading ? (
                <div className="p-12 flex justify-center">
                  <div className="w-8 h-8 border-4 border-primary-500 border-t-transparent rounded-full animate-spin" />
                </div>
              ) : (
                <table className="w-full">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">游戏</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">状态</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">团队</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">数据</th>
                      <th className="px-6 py-4 text-left text-sm font-semibold text-gray-700">操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {visibleGames.map((game) => (
                      <tr key={game.id} className="hover:bg-gray-50">
                        <td className="px-6 py-4">
                          <div className="font-medium text-gray-800">{game.title}</div>
                          <div className="text-sm text-gray-500">ID {game.id} · {game.category}</div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={`px-2 py-1 rounded-full text-sm ${statusClass[game.status]}`}>
                            {statusLabel[game.status]}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-gray-600">
                          <span className="flex items-center gap-1"><Users className="w-4 h-4" />{game.author_name || '未知'}</span>
                        </td>
                        <td className="px-6 py-4 text-gray-500">
                          <span className="flex items-center gap-1"><Star className="w-4 h-4 text-yellow-400" />{Number(game.average_score || 0).toFixed(1)}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex gap-2">
                            {game.status === 'preheat' && (
                              <button
                                onClick={() => void handlePublish(game.id)}
                                disabled={publishingId === game.id}
                                className="px-3 py-1 bg-green-500 text-white text-sm rounded-lg disabled:opacity-50"
                              >
                                {publishingId === game.id ? '发布中...' : '发布'}
                              </button>
                            )}
                            {game.status === 'published' && (
                              <>
                                <button onClick={() => setEditingGame(game)} disabled={busyGameId === game.id} className="px-3 py-1 bg-blue-500 text-white text-sm rounded-lg disabled:opacity-50">编辑</button>
                                <button onClick={() => void offlineGame(game)} disabled={busyGameId === game.id} className="px-3 py-1 bg-amber-500 text-white text-sm rounded-lg disabled:opacity-50">下架</button>
                              </>
                            )}
                            <button onClick={() => void permanentlyDeleteGame(game)} disabled={busyGameId === game.id} className="px-3 py-1 bg-red-600 text-white text-sm rounded-lg disabled:opacity-50">永久删除</button>
                            <button
                              onClick={() => navigate(game.status === 'preheat' ? `/game/preheat/${game.id}` : `/game/${game.id}`)}
                              className="flex items-center gap-1 px-3 py-1 bg-gray-100 text-gray-600 text-sm rounded-lg"
                            >
                              <Eye className="w-4 h-4" />查看
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              {!loading && visibleGames.length === 0 && (
                <div className="p-12 text-center text-gray-400">暂无游戏</div>
              )}
            </div>
          </>
        )}
      </div>
      {editingGame && <AdminGameEditor game={editingGame} saving={busyGameId === editingGame.id} onClose={() => setEditingGame(null)} onSave={saveGame} />}
    </div>
  );
}
