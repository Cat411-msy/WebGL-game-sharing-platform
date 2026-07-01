export type UserRole = 'student' | 'teacher' | 'superadmin';
export type UserStatus = 'active' | 'disabled';

export interface User {
  id: number;
  studentId: string;
  name: string;
  role: UserRole;
  mustChangePassword: boolean;
  status?: UserStatus;
}

export interface Game {
  id: number;
  title: string;
  category: string;
  icon_path: string;
  description: string;
  play_instructions?: string;
  author_display_name?: string;
  status: 'draft' | 'uploading' | 'processing' | 'preheat' | 'published' | 'failed' | 'offline' | 'deleting';
  webgl_path?: string;
  zip_oss_key?: string;
  play_base_url?: string;
  entry_url?: string;
  file_size?: number;
  processing_progress?: number;
  error_message?: string;
  author_id: number;
  author_name?: string;
  author_student_id?: string;
  online_at?: string;
  average_score?: number;
  rating_count?: number;
  click_count?: number;
  interest_count?: number;
}

export interface Rating {
  id: number;
  game_id: number;
  user_id: number;
  rater_name?: string;
  score: number;
  creativity_score?: number | null;
  visual_score?: number | null;
  experience_score?: number | null;
  comment: string;
  created_at: string;
  user_name?: string;
  user_student_id?: string;
}

export interface RatingSummary {
  game_id: string;
  avg_score: number;
  rating_count: number;
}

export interface LoginResponse {
  token: string;
  role: UserRole;
  userId: number;
  studentId: string;
  name: string;
  mustChangePassword: boolean;
}

export interface InterestResponse {
  message: string;
  interested: boolean;
}

export interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
}

export interface TeacherAccount extends User {
  role: 'teacher';
  status: UserStatus;
}

export interface CreateTeacherInput {
  student_id: string;
  name: string;
  password: string;
}

export interface LoginForm {
  student_id: string;
  password: string;
}

export interface CreateUploadSessionInput {
  fileName: string;
  fileSize: number;
  clientRequestId: string;
}

export interface UploadSession {
  uploadSessionId: string;
  region: string;
  bucket: string;
  objectKey: string;
  maxSize: number;
  expiresAt: string;
  credentials: {
    accessKeyId: string;
    accessKeySecret: string;
    securityToken: string;
  };
}

export interface CompleteUploadInput {
  uploadSessionId: string;
}

export interface ProcessingStatus {
  id: number;
  status: Game['status'];
  progress: number;
  error_message?: string;
  webgl_path?: string;
  play_base_url?: string;
  entry_url?: string;
}

export interface PlaySessionStatus {
  id: string;
  status: 'active' | 'completed' | 'expired';
  activeSeconds: number;
  requiredSeconds: number;
  canCompleteLegacy: boolean;
  completionSource?: 'game_event' | 'legacy_confirm';
}
