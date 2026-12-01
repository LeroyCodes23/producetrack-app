'use client';

import { createContext, useContext, ReactNode } from 'react';
import { useSession, signOut as nextAuthSignOut } from 'next-auth/react';

export type UserRole = 'admin' | 'employee' | 'producer';

export interface AuthUser {
  id?: string;
  email: string;
  name: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  userType: 'Admin' | 'Employee' | 'Producer';
  clientNumber?: string | null;
}

interface AuthContextType {
  user: AuthUser | null;
  userRole: UserRole | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { data: session, status } = useSession();

  const user: AuthUser | null = session?.user
    ? {
        id: session.user.id,
        email: session.user.email || '',
        name: session.user.name || '',
        firstName: session.user.firstName,
        lastName: session.user.lastName,
        username: session.user.username,
        userType: session.user.userType || 'Producer',
        clientNumber: session.user.clientNumber || null,
      }
    : null;

  const userRole: UserRole | null = user
    ? user.userType === 'Admin'
      ? 'admin'
      : user.userType === 'Employee'
        ? 'employee'
        : 'producer'
    : null;

  const logout = () => {
    nextAuthSignOut({ redirectTo: '/login' });
  };

  const value = {
    user,
    userRole,
    isAuthenticated: !!user,
    isLoading: status === 'loading',
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}