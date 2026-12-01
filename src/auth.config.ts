// src/auth.config.ts
import type { NextAuthConfig } from 'next-auth';
import type { JWT } from 'next-auth/jwt';
import MicrosoftEntraID from 'next-auth/providers/microsoft-entra-id';

// ---- Azure AD group IDs (from Azure) ----
const ADMIN_GROUP_ID = process.env.AUTH_ADMIN_GROUP_ID;
const EMPLOYEE_GROUP_ID = process.env.AUTH_EMPLOYEE_GROUP_ID;

export type UserType = 'Admin' | 'Employee' | 'Producer';

function determineRole(
  roles: string[] | undefined,
  email: string | undefined
): UserType | null {
  if (ADMIN_GROUP_ID && roles?.includes(ADMIN_GROUP_ID)) return 'Admin';
  if (EMPLOYEE_GROUP_ID && roles?.includes(EMPLOYEE_GROUP_ID)) return 'Employee';
  if (email && /^\d+@/i.test(email)) return 'Producer';
  return null;
}

function extractClientNumber(email: string | undefined): string | null {
  if (!email) return null;
  const match = email.match(/^(\d+)@/i);
  return match ? match[1] : null;
}

export const authConfig = {
  providers: [
    MicrosoftEntraID({
      clientId: process.env.AUTH_MICROSOFT_ENTRA_ID_ID,
      clientSecret: process.env.AUTH_MICROSOFT_ENTRA_ID_SECRET,
      issuer: process.env.AUTH_MICROSOFT_ENTRA_ID_ISSUER,
    }),
  ],
  session: { strategy: 'jwt' },
  pages: {
    signIn: '/login',
    error: '/login',
  },
  trustHost: true,

  // ==================== TEMP DEBUG EVENTS ====================
  events: {
    async signIn({ user, profile }) {
      console.error('========== SIGN IN EVENT ==========');
      console.error('user.email:', user?.email);
      console.error('profile.email:', profile?.email);
      console.error('profile.preferred_username:', profile?.preferred_username);
      console.error('profile.upn:', profile?.upn);
      console.error('profile.roles:', JSON.stringify(profile?.roles));
      console.error('====================================');
    },
  },
  // ==================== END TEMP DEBUG ====================

  callbacks: {
    async jwt({ token, account, profile }) {
      if (account && profile) {
        const profileEmail = typeof profile.email === 'string' ? profile.email : undefined;
        const preferredUsername = typeof profile.preferred_username === 'string' ? profile.preferred_username : undefined;
        const upn = typeof profile.upn === 'string' ? profile.upn : undefined;
        const roles = Array.isArray(profile.roles)
          ? profile.roles.filter((role): role is string => typeof role === 'string') : undefined;
        // ==================== TEMP DEBUG ====================
        console.error('========== JWT DEBUG ==========');
        console.error('profile.email:', JSON.stringify(profileEmail));
        console.error('profile.preferred_username:', preferredUsername);
        console.error('profile.upn:', upn);
        console.error('profile.roles:', JSON.stringify(roles));
        console.error('ADMIN_GROUP_ID:', ADMIN_GROUP_ID);
        console.error('EMPLOYEE_GROUP_ID:', EMPLOYEE_GROUP_ID);
        console.error('email regex match:', /^\d+@/i.test(profileEmail || ''));
        console.error('determineRole result:', determineRole(roles, profileEmail));
        console.error('==============================');
        // ==================== END TEMP DEBUG ====================

        const email = profileEmail || preferredUsername || upn;
        const name = typeof profile.name === 'string' ? profile.name : undefined;

        const nameParts = (name || email || '').split(' ');
        const firstName = nameParts[0] || '';
        const lastName = nameParts.slice(1).join(' ') || '';
        const username = email ? email.split('@')[0].toLowerCase() : '';

        const userType = determineRole(roles, email);
        const clientNumber = userType === 'Producer' ? extractClientNumber(email) : null;

        token.email = email;
        token.name = name;
        token.userType = userType;
        token.clientNumber = clientNumber;
        token.firstName = firstName;
        token.lastName = lastName;
        token.username = username;
        token.roles = roles;
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        const userToken = token as JWT;
        session.user.userType = userToken.userType || null;
        session.user.clientNumber = userToken.clientNumber || null;
        session.user.firstName = userToken.firstName;
        session.user.lastName = userToken.lastName;
        session.user.username = userToken.username;
        session.user.roles = userToken.roles;
        session.user.email = token.email as string;
        session.user.name = token.name as string;
      }
      return session;
    },

    authorized({ auth, request: { nextUrl } }) {
      const isLoggedIn = !!auth?.user;
      const { pathname } = nextUrl;
      const userType = auth?.user?.userType;

      const isOnLogin = pathname.startsWith('/login');
      const isOnApiAuth = pathname.startsWith('/api/auth');
      const isOnApiHealth = pathname.startsWith('/api/health');
      const isOnNoAccess = pathname.startsWith('/no-access');
      const isPublic = isOnLogin || isOnApiAuth || isOnApiHealth || isOnNoAccess;

      if (isPublic) {
        if (isLoggedIn && userType && isOnLogin) {
          const redirectTo = userType === 'Producer' ? '/producer-portal' : '/dashboard';
          return Response.redirect(new URL(redirectTo, nextUrl));
        }
        return true;
      }

      if (!isLoggedIn) {
        return false;
      }

      if (!userType) {
        return Response.redirect(new URL('/no-access', nextUrl));
      }

      const isOnDashboard = pathname.startsWith('/dashboard');

      if (isOnDashboard && userType === 'Producer') {
        return Response.redirect(new URL('/producer-portal', nextUrl));
      }

      const isOnProducers = pathname.startsWith('/producers');

      if (isOnProducers && userType === 'Producer') {
        return Response.redirect(new URL('/producer-portal', nextUrl));
      }

      const isOnSensus = pathname.startsWith('/sensus');

      if (isOnSensus && userType !== 'Producer') {
        return Response.redirect(new URL('/producers', nextUrl));
      }

      return true;
    },
  },
} satisfies NextAuthConfig;