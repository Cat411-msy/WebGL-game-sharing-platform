import axios, { AxiosResponse } from 'axios';
import {
  User,
  Game,
  Rating,
  RatingSummary,
  LoginResponse,
  InterestResponse,
  UploadSession,
  ProcessingStatus,
  CompleteUploadInput,
  CreateTeacherInput,
  CreateUploadSessionInput,
  TeacherAccount,
  UserStatus,
  PlaySessionStatus,
} from '../types';

const API_BASE_URL = '/api';

const axiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

axiosInstance.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

const redirect = (path: string) => {
  window.history.replaceState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

export const AUTH_SESSION_INVALIDATED_EVENT = 'auth-session-invalidated';

export const handleAuthError = (status?: number) => {
  if (status === 401) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.dispatchEvent(new Event(AUTH_SESSION_INVALIDATED_EVENT));
    redirect('/login?reason=session-expired');
  } else if (status === 403 && window.location.pathname !== '/') {
    redirect('/?reason=forbidden');
  }
};

axiosInstance.interceptors.response.use(
  (response) => response,
  (error) => {
    handleAuthError(error.response?.status);
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: async (studentId: string, password: string): Promise<AxiosResponse<LoginResponse>> => {
    return axiosInstance.post('/auth/login', {
      student_id: studentId,
      password,
    });
  },

  register: async (studentId: string, password: string, name: string, role: string = 'student'): Promise<AxiosResponse<LoginResponse>> => {
    return axiosInstance.post('/auth/register', {
      student_id: studentId,
      password,
      name,
      role,
    });
  },

  getMe: async (): Promise<AxiosResponse<User>> => {
    return axiosInstance.get('/auth/me');
  },

  changePassword: async (
    currentPassword: string,
    newPassword: string
  ): Promise<AxiosResponse<{ message: string; mustChangePassword: false; token: string }>> => {
    return axiosInstance.post('/auth/change-password', {
      currentPassword,
      newPassword,
    });
  },
};

export const gameAPI = {
  createGame: async (formData: FormData): Promise<AxiosResponse<Game>> => {
    return axiosInstance.post('/games', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },

  createUploadSession: async (
    id: number,
    fileInfo: CreateUploadSessionInput
  ): Promise<AxiosResponse<UploadSession>> => {
    return axiosInstance.post(`/games/${id}/upload-session`, fileInfo);
  },

  completeUpload: async <T extends CompleteUploadInput>(
    id: number,
    uploadInfo: T
  ): Promise<AxiosResponse<{ message: string; status: string }>> => {
    return axiosInstance.post(`/games/${id}/upload-complete`, {
      uploadSessionId: uploadInfo.uploadSessionId,
    });
  },

  getProcessingStatus: async (id: number): Promise<AxiosResponse<ProcessingStatus>> => {
    return axiosInstance.get(`/games/${id}/processing-status`);
  },

  getAdminGames: async (): Promise<AxiosResponse<Game[]>> => {
    return axiosInstance.get('/games/admin/all');
  },

  updateAdminGame: async (id: number, formData: FormData): Promise<AxiosResponse<{ id: number }>> =>
    axiosInstance.put(`/games/admin/${id}`, formData, { headers: { 'Content-Type': 'multipart/form-data' } }),

  offlineAdminGame: async (id: number): Promise<AxiosResponse<{ id: number; status: 'offline' }>> =>
    axiosInstance.post(`/games/admin/${id}/offline`),

  deleteAdminGame: async (id: number): Promise<AxiosResponse<{ id: number }>> =>
    axiosInstance.delete(`/games/admin/${id}`),

  clearDeletingAdminGames: async (): Promise<AxiosResponse<{ deleted: Array<{ id: number }>; failed: Array<{ id: number; error: string }> }>> =>
    axiosInstance.delete('/games/admin/deleting'),

  publishGamesBatch: async (
    gameIds: number[]
  ): Promise<AxiosResponse<{ published: Array<{ id: number; status: string }>; failed: Array<{ id: number; error: string }> }>> => {
    return axiosInstance.post('/games/admin/publish-batch', { gameIds });
  },

  publishGame: async (id: number): Promise<AxiosResponse<{ message: string; status: string }>> => {
    return axiosInstance.put(`/games/${id}/publish`);
  },

  getPreheatGames: async (): Promise<AxiosResponse<Game[]>> => {
    return axiosInstance.get('/games/preheat');
  },

  getPublishedGames: async (): Promise<AxiosResponse<Game[]>> => {
    return axiosInstance.get('/games');
  },

  getGamePreview: async (id: number): Promise<AxiosResponse<Game>> => {
    return axiosInstance.get(`/games/${id}/preview`);
  },

  getGameDetail: async (id: number): Promise<AxiosResponse<Game>> => {
    return axiosInstance.get(`/games/${id}`);
  },

  toggleInterest: async (id: number): Promise<AxiosResponse<InterestResponse>> => {
    return axiosInstance.post(`/games/${id}/interest`);
  },
};

export const adminUserAPI = {
  listTeachers: async (): Promise<AxiosResponse<{ teachers: TeacherAccount[] }>> => {
    return axiosInstance.get('/admin/teachers');
  },

  createTeacher: async (
    input: CreateTeacherInput
  ): Promise<AxiosResponse<{ user: TeacherAccount }>> => {
    return axiosInstance.post('/admin/teachers', input);
  },

  updateUserStatus: async (
    id: number,
    status: UserStatus
  ): Promise<AxiosResponse<{ id: number; status: UserStatus }>> => {
    return axiosInstance.patch(`/admin/users/${id}/status`, { status });
  },

  resetUserPassword: async (
    id: number,
    temporaryPassword: string
  ): Promise<AxiosResponse<{ id: number; mustChangePassword: true }>> => {
    return axiosInstance.post(`/admin/users/${id}/reset-password`, {
      temporaryPassword,
    });
  },
};

export const ratingAPI = {
  submitRating: async (gameId: number, input: {
    creativity_score: number;
    visual_score: number;
    experience_score: number;
    comment: string;
  }): Promise<AxiosResponse> => {
    return axiosInstance.post('/ratings', {
      game_id: gameId,
      ...input,
    });
  },

  getRatingSummary: async (gameId: number): Promise<AxiosResponse<RatingSummary>> => {
    return axiosInstance.get(`/ratings/summary/${gameId}`);
  },

  getGameRatings: async (gameId: number): Promise<AxiosResponse<Rating[]>> => {
    return axiosInstance.get(`/ratings/${gameId}`);
  },

  exportRatings: async (gameId?: number): Promise<AxiosResponse> => {
    const params = gameId ? { gameId } : {};
    return axiosInstance.get('/ratings/export', {
      params,
      responseType: 'blob',
    });
  },
};

export const playSessionAPI = {
  start: (gameId: number): Promise<AxiosResponse<PlaySessionStatus>> =>
    axiosInstance.post(`/games/${gameId}/play-sessions`, {}),
  getStatus: (gameId: number): Promise<AxiosResponse<PlaySessionStatus>> =>
    axiosInstance.get(`/games/${gameId}/play-status`),
  heartbeat: (sessionId: string): Promise<AxiosResponse<PlaySessionStatus>> =>
    axiosInstance.post(`/play-sessions/${sessionId}/heartbeat`, {}),
  completeEvent: (sessionId: string): Promise<AxiosResponse<PlaySessionStatus>> =>
    axiosInstance.post(`/play-sessions/${sessionId}/complete-event`, {}),
  completeLegacy: (sessionId: string): Promise<AxiosResponse<PlaySessionStatus>> =>
    axiosInstance.post(`/play-sessions/${sessionId}/complete-legacy`, {}),
};

export default axiosInstance;
