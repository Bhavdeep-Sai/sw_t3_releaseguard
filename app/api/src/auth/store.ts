export interface AuthUserRecord {
  id: string;
  name: string;
  email: string;
  passwordHash: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthSessionRecord {
  tokenHash: string;
  userId: string;
  expiresAt: Date;
  createdAt: Date;
  user: AuthUserRecord;
}

export interface AuthStore {
  user: {
    create(args: {
      data: { name: string; email: string; passwordHash: string };
    }): Promise<AuthUserRecord>;
    findUnique(args: {
      where: { email: string };
    }): Promise<AuthUserRecord | null>;
  };
  session: {
    create(args: {
      data: { tokenHash: string; userId: string; expiresAt: Date };
    }): Promise<{ tokenHash: string }>;
    findUnique(args: {
      where: { tokenHash: string };
      include: { user: true };
    }): Promise<AuthSessionRecord | null>;
    deleteMany(args: {
      where: { tokenHash: string };
    }): Promise<{ count: number }>;
  };
}

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
}

export function toPublicUser(user: AuthUserRecord): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.createdAt,
  };
}
