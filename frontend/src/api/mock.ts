import { Game, Rating, User, LoginResponse, InterestResponse } from '../types';

export const mockPreheatGames: Game[] = [
  {
    id: 1,
    title: '太空探险',
    category: '冒险',
    icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=space%20adventure%20game%20icon%20futuristic%20rocket&image_size=square',
    description: '探索未知的宇宙空间，发现神秘的星球和外星生命。在浩瀚的宇宙中寻找人类新家园。',
    status: 'preheat',
    author_id: 1,
    click_count: 128,
    interest_count: 45,
  },
  {
    id: 2,
    title: '像素地牢',
    category: 'RPG',
    icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=pixel%20dungeon%20game%20icon%20retro%20style&image_size=square',
    description: '经典像素风格的地牢探险游戏，收集装备、击败怪物、揭开地牢的秘密。',
    status: 'preheat',
    author_id: 2,
    click_count: 96,
    interest_count: 32,
  },
  {
    id: 3,
    title: '极速赛车',
    category: '竞速',
    icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=racing%20game%20icon%20sports%20car%20speed&image_size=square',
    description: '体验极速狂飙的快感，在各种赛道上展示你的驾驶技术，成为冠军车手！',
    status: 'preheat',
    author_id: 3,
    click_count: 156,
    interest_count: 67,
  },
];

export const mockPublishedGames: Game[] = [
  {
    id: 4,
    title: '方块消消乐',
    category: '休闲',
    icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=puzzle%20game%20icon%20colorful%20blocks&image_size=square',
    description: '一款轻松有趣的消除类游戏，匹配相同颜色的方块获得高分！',
    status: 'published',
    webgl_path: '/games/4',
    author_id: 4,
    author_name: '李四',
    author_student_id: '2024004',
    online_at: '2024-01-15 10:00:00',
    average_score: 4.5,
    rating_count: 28,
  },
  {
    id: 5,
    title: '射击大作战',
    category: '动作',
    icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=shooting%20game%20icon%20gun%20action&image_size=square',
    description: '刺激的射击游戏，消灭敌人，保护基地，成为最强战士！',
    status: 'published',
    webgl_path: '/games/5',
    author_id: 5,
    author_name: '王五',
    author_student_id: '2024005',
    online_at: '2024-01-20 14:30:00',
    average_score: 4.2,
    rating_count: 19,
  },
  {
    id: 6,
    title: '农场物语',
    category: '模拟',
    icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=farming%20simulation%20game%20icon%20farm%20nature&image_size=square',
    description: '经营自己的农场，种植作物，养殖动物，打造梦想田园！',
    status: 'published',
    webgl_path: '/games/6',
    author_id: 6,
    author_name: '赵六',
    author_student_id: '2024006',
    online_at: '2024-01-25 09:00:00',
    average_score: 4.8,
    rating_count: 35,
  },
];

export const mockRatings: Rating[] = [
  {
    id: 1,
    game_id: 4,
    user_id: 1,
    score: 5,
    comment: '非常有趣的游戏，画面精美，玩法简单易上手！',
    created_at: '2024-01-16 10:30:00',
    user_name: '张三',
    user_student_id: '2024001',
  },
  {
    id: 2,
    game_id: 4,
    user_id: 2,
    score: 4,
    comment: '不错的休闲游戏，消磨时间的好选择。',
    created_at: '2024-01-17 15:20:00',
    user_name: '李四',
    user_student_id: '2024002',
  },
  {
    id: 3,
    game_id: 4,
    user_id: 3,
    score: 5,
    comment: '五星好评！期待更多关卡！',
    created_at: '2024-01-18 09:45:00',
    user_name: '王五',
    user_student_id: '2024003',
  },
];

export const mockUser: User = {
  id: 1,
  studentId: '2024001',
  name: '张三',
  role: 'student',
  mustChangePassword: false,
};

export const mockTeacherUser: User = {
  id: 100,
  studentId: 'teacher001',
  name: '李老师',
  role: 'teacher',
  mustChangePassword: false,
};

export const mockLoginResponse: LoginResponse = {
  token: 'mock-token-12345',
  role: 'student',
  userId: 1,
  studentId: '2024001',
  mustChangePassword: false,
  name: '张三',
};

export const mockInterestResponse: InterestResponse = {
  message: '已标记感兴趣',
  interested: true,
};

export const mockGamePreview: Game = {
  id: 1,
  title: '太空探险',
  category: '冒险',
  icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=space%20adventure%20game%20icon%20futuristic%20rocket&image_size=square',
  description: '探索未知的宇宙空间，发现神秘的星球和外星生命。在浩瀚的宇宙中寻找人类新家园。',
  status: 'preheat',
  author_id: 1,
  click_count: 129,
  interest_count: 46,
};

export const mockGameDetail: Game = {
  id: 4,
  title: '方块消消乐',
  category: '休闲',
  icon_path: 'https://neeko-copilot.bytedance.net/api/text_to_image?prompt=puzzle%20game%20icon%20colorful%20blocks&image_size=square',
  description: '一款轻松有趣的消除类游戏，匹配相同颜色的方块获得高分！',
  status: 'published',
  webgl_path: '/games/4',
  author_id: 4,
  author_name: '李四',
  author_student_id: '2024004',
  online_at: '2024-01-15 10:00:00',
  average_score: 4.5,
  rating_count: 28,
};

export const mockRatingSummary = {
  game_id: '4',
  avg_score: 4.5,
  rating_count: 28,
};
