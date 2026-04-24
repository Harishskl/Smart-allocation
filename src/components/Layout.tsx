import React from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { LogOut, User, MapPin, List, PlusCircle, Heart, User as UserIcon } from 'lucide-react';
import { auth, signOut } from '../firebase';
import { UserProfile } from '../types';
import { VerifiedTick, TrustBadge, cn } from './Shared';

interface LayoutProps {
  children: React.ReactNode;
  user: UserProfile | null;
  onSignOut: () => void;
  onProfileClick?: () => void;
  onDevSwitchRole?: (role: UserProfile['role']) => void;
  isAdmin?: boolean;
  isAdminMode?: boolean;
  onToggleAdminMode?: () => void;
}

export default function Layout({ children, user, onSignOut, onProfileClick, onDevSwitchRole, isAdmin, isAdminMode, onToggleAdminMode }: LayoutProps) {
  return (
    <div className="min-h-screen bg-gray-50 flex flex-col">
      <header className="bg-white border-b border-gray-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-1 sm:gap-2">
            <img src="/logo.webp" alt="FoodforAll Logo" className="w-6 h-6 sm:w-8 sm:h-8 object-contain" />
            <span className="text-lg sm:text-xl font-bold text-gray-900 tracking-tight shrink-0">FoodforAll</span>
          </div>

          {user && (
            <div className="flex items-center gap-1 sm:gap-3">
              <button
                onClick={onProfileClick}
                className="flex items-center gap-2 pr-1 sm:pr-2 rounded-full hover:bg-gray-100 transition-colors group shrink-0"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden border border-gray-200 bg-gray-50 flex items-center justify-center">
                  {user.photoURL ? (
                    <img src={user.photoURL} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <UserIcon className="w-4 h-4 sm:w-5 sm:h-5 text-gray-400 group-hover:text-blue-500" />
                  )}
                </div>
                <div className="hidden lg:flex flex-col items-start leading-tight">
                  <span className="text-sm font-bold text-gray-900 flex items-center gap-1">
                    {user.name}
                    {((user.role === 'donor' && user.totalUploads > 10) || 
                      (user.role === 'volunteer' && user.successfulDeliveries > 10)) && <VerifiedTick />}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[10px] text-gray-500 uppercase font-bold tracking-wider">{user.role}</span>
                    <TrustBadge level={user.trustLevel} />
                  </div>
                </div>
              </button>
              
              <div className="hidden sm:block w-px h-8 bg-gray-200 mx-1 shrink-0"></div>

              {isAdmin && (
                <button
                  onClick={onToggleAdminMode}
                  className={cn(
                    "px-3 sm:px-4 py-2 rounded-xl text-[8px] sm:text-[10px] font-black uppercase tracking-widest transition-all shrink-0",
                    isAdminMode 
                      ? "bg-gray-900 text-white shadow-xl shadow-gray-200" 
                      : "bg-emerald-50 text-emerald-600 border border-emerald-100 hover:bg-emerald-100"
                  )}
                >
                  {isAdminMode ? 'Exit' : 'Admin'}
                </button>
              )}
              
              {onDevSwitchRole && !isAdminMode && (
                <div className="flex items-center gap-0.5 sm:gap-1 bg-orange-50 p-0.5 sm:p-1 rounded-xl border border-orange-100 shrink-0">
                  <span className="hidden sm:inline text-[8px] font-bold text-orange-600 uppercase px-1 sm:px-2">Dev</span>
                  {(['donor', 'volunteer', 'ngo'] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => onDevSwitchRole(r)}
                      className={`px-1.5 sm:px-2 py-1 rounded-lg text-[8px] sm:text-[10px] font-bold uppercase transition-all ${
                        user.role === r ? 'bg-orange-500 text-white' : 'text-orange-500 hover:bg-orange-100'
                      }`}
                    >
                      {r.slice(0, 1)}
                    </button>
                  ))}
                </div>
              )}
              
              <button
                onClick={() => signOut(auth)}
                className="p-1 sm:p-2 text-gray-500 hover:text-red-500 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                title="Sign Out"
              >
                <LogOut className="w-4 h-4 sm:w-5 sm:h-5" />
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 py-8">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.4 }}
        >
          {children}
        </motion.div>
      </main>

      </div>
  );
}
