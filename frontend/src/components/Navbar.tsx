import { Download, Home, LogOut, Settings, User } from './icons';
import { User as UserType, UserRole } from '../types';

interface NavbarProps {
  user: UserType | null;
  onLogout: () => void;
}

const roleLabel: Record<UserRole, string> = {
  student: '学生',
  teacher: '教师',
  superadmin: '超级管理员',
};

const navClass = 'inline-flex items-center gap-2 text-gray-600 hover:text-primary-600 transition-colors';

export function Navbar({ user, onLogout }: NavbarProps) {
  const canReview = user?.role === 'teacher' || user?.role === 'superadmin';
  const uploadHref = user ? '/upload' : '/login?redirect=/upload';

  return (
    <nav className="fixed inset-x-0 top-0 z-50 border-b border-slate-200/80 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="/" className="flex items-center gap-3" aria-label="游戏互评平台">
          <img src="/brand-icon.png" alt="平台品牌图标" className="h-9 w-9 rounded-xl object-cover" />
          <span className="hidden text-lg font-bold tracking-tight text-slate-900 sm:block">游戏互评平台</span>
        </a>

        <div className="flex items-center gap-3 sm:gap-5">
          <a href="/" className={navClass}><Home className="h-5 w-5" /><span>首页</span></a>
          {(!user || user.role === 'student') && (
            <a href={uploadHref} className={navClass}><Download className="h-5 w-5" /><span>上传游戏</span></a>
          )}
          {canReview && (
            <a href="/admin" className={navClass}><Settings className="h-5 w-5" /><span>审核发布</span></a>
          )}
          {user?.role === 'superadmin' && (
            <a href="/admin?section=teachers" className={`${navClass} hidden md:inline-flex`}>
              <User className="h-5 w-5" /><span>教师管理</span>
            </a>
          )}

          {user ? (
            <div className="flex items-center gap-2 border-l border-slate-200 pl-3">
              <a href="/change-password" className="hidden text-right sm:block">
                <span className="block text-sm font-semibold text-slate-800">{user.name}</span>
                <span className="block text-xs text-slate-500">{roleLabel[user.role]}</span>
              </a>
              <button onClick={onLogout} className="rounded-lg p-2 text-slate-500 hover:bg-red-50 hover:text-red-600" title="退出登录">
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          ) : (
            <a href="/login" className="rounded-lg bg-primary-500 px-4 py-2 text-white hover:bg-primary-600">登录</a>
          )}
        </div>
      </div>
    </nav>
  );
}
