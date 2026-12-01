import type { DefaultSession } from 'next-auth';
import type { UserType } from '@/auth.config';

declare module 'next-auth' {
  interface Session {
    user: DefaultSession['user'] & {
      userType?: UserType | null;
      clientNumber?: string | null;
      firstName?: string;
      lastName?: string;
      username?: string;
      roles?: string[];
    };
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    userType?: UserType | null;
    clientNumber?: string | null;
    firstName?: string;
    lastName?: string;
    username?: string;
    roles?: string[];
  }
}
