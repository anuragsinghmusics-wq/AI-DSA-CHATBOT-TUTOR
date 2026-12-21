'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LogIn, LogOut, User } from 'lucide-react';
import { getAuthMe, logoutUser } from '@/lib/api';
import type { AuthUser } from '@/types';

export function AuthNavButton() {
  const router = useRouter();
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    getAuthMe().then((u) => {
      if (!active) return;
      setUser(u);
      setLoaded(true);
    });
    return () => {
      active = false;
    };
  }, []);

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    router.refresh();
  };

  if (!loaded) return null;

  if (!user) {
    return (
      <Link
        href="/login"
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gradient-to-r from-brand-500 to-brand-600 hover:from-brand-600 hover:to-brand-700 text-white text-xs font-bold shadow-sm shadow-brand-500/20 transition-all"
      >
        <LogIn className="w-3.5 h-3.5" />
        <span>Sign In</span>
      </Link>
    );
  }

  return (
    <div className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-xl bg-white border border-gray-200 shadow-xs">
      <div className="w-5 h-5 rounded-full bg-orange-100 text-brand-700 flex items-center justify-center flex-shrink-0">
        <User className="w-3 h-3" />
      </div>
      <span className="text-xs font-semibold text-gray-800 max-w-[110px] truncate" title={user.email}>
        {user.name}
      </span>
      <button
        type="button"
        onClick={handleLogout}
        title="Sign out"
        className="p-1 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
      >
        <LogOut className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
