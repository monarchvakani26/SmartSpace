import { create } from 'zustand';
import { User } from '../types';

const TOKEN_KEY = 'aip_token';
const USER_KEY = 'aip_user';

function readStoredUser(): User | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? (JSON.parse(raw) as User) : null;
  } catch {
    return null;
  }
}

const storedToken = localStorage.getItem(TOKEN_KEY);
const storedUser = readStoredUser();

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  login: (user: User, token: string) => void;
  logout: () => void;
}

const defaultUser: User = {
  id: 'u-1',
  name: 'Rajesh Kumar',
  email: 'admin@aiinteriorplanner.com',
  role: 'ADMIN',
};

export const useAuthStore = create<AuthState>((set) => ({
  user: storedUser || defaultUser,
  token: storedToken || 'demo-token',
  isAuthenticated: true,
  login: (user, token) => {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
    set({ user, token, isAuthenticated: true });
  },
  logout: () => {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
    set({ user: null, token: null, isAuthenticated: false });
  },
}));
