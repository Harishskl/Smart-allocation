import React from 'react';
import { Heart, TrendingUp, TrendingDown, Shield, Package, CheckCircle, Navigation } from 'lucide-react';
import { UserProfile } from '../../types';
import { cn, StarRating } from '../Shared';

export function ImpactDashboard({ user }: { user: UserProfile }) {
  const baseMeals = user.role === 'donor' ? (user.totalUploads || 0) * 15 : (user.successfulDeliveries || 0) * 12;
  const mealsProvided = baseMeals + Math.floor((user.reliability || 0) * 10);
  const co2Saved = (mealsProvided * 2.5).toFixed(1);

  const badges = [];
  if (user.successfulDeliveries && user.successfulDeliveries > 0) badges.push({ icon: Heart, label: 'First Rescue', color: 'text-rose-500', bg: 'bg-rose-50' });
  if (user.reliability && user.reliability > 0.9) badges.push({ icon: Shield, label: 'Top Reliable', color: 'text-blue-500', bg: 'bg-blue-50' });
  if (mealsProvided > 50) badges.push({ icon: TrendingUp, label: 'High Impact', color: 'text-emerald-500', bg: 'bg-emerald-50' });
  if (user.role === 'volunteer' && user.successfulDeliveries && user.successfulDeliveries > 10) badges.push({ icon: Navigation, label: 'Road Warrior', color: 'text-purple-500', bg: 'bg-purple-50' });

  return (
    <div className="bg-white p-6 rounded-3xl border border-gray-100 shadow-sm col-span-full">
      <div className="flex items-center justify-between mb-6">
        <h3 className="font-bold text-gray-900 text-lg">Your Impact Dashboard</h3>
        <span className="px-3 py-1 bg-green-50 text-green-600 rounded-full text-[10px] font-bold uppercase tracking-wider">
          Global Rank: Top {(100 - (user.reliability || 0.5) * 20).toFixed(0)}%
        </span>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <Package className="w-3 h-3 text-emerald-500" /> Meals Served
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{mealsProvided}</div>
        </div>
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <TrendingDown className="w-3 h-3 text-emerald-500" /> CO₂ Diverted
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{co2Saved} <span className="text-sm font-bold text-gray-400">kg</span></div>
        </div>
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <CheckCircle className="w-3 h-3 text-emerald-500" /> Tasks Run
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{user.role === 'donor' ? (user.totalUploads||0) : (user.successfulDeliveries||0)}</div>
        </div>
        <div className="p-4 bg-gray-50 rounded-2xl border border-gray-100">
          <div className="text-gray-500 mb-1 flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
            <StarRating score={user.rating || 5} />
          </div>
          <div className="text-2xl lg:text-3xl font-black text-gray-900">{user.rating?.toFixed(1) || '5.0'}</div>
        </div>
      </div>

      <div>
        <h4 className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Milestone Badges</h4>
        {badges.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {badges.map((b, i) => (
              <div key={i} className={cn("px-3 py-1.5 rounded-xl flex items-center gap-1.5 font-bold text-[10px] sm:text-xs uppercase tracking-wider", b.bg, b.color)}>
                <b.icon className="w-3 h-3" />
                {b.label}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs font-semibold text-gray-400">Complete more tasks to start earning badges!</p>
        )}
      </div>
    </div>
  );
}
