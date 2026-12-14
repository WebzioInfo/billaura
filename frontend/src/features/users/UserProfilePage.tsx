import React, { useEffect, useRef, useState } from 'react';
import { IconUser as User, IconShield as Shield, IconKey as Key, IconBell as Bell, IconClock as Clock, IconCamera as Camera } from '@tabler/icons-react';
import { useSessionStore } from '../auth/stores/sessionStore';
import apiClient from '@/core/api';
import notification from '@/core/services/NotificationService';

export const UserProfilePage = () => {
  const { user } = useSessionStore();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [notifPrefs, setNotifPrefs] = useState({
    platformAdminEmails: true,
    promotionalEmails: true,
    supportUpdateEmails: true,
  });
  const [savingNotifKey, setSavingNotifKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .get('/users/me/notifications')
      .then((res: any) => {
        const data = res?.data ?? res;
        if (active && data && typeof data.platformAdminEmails === 'boolean') {
          setNotifPrefs({
            platformAdminEmails: data.platformAdminEmails,
            promotionalEmails: data.promotionalEmails,
            supportUpdateEmails: data.supportUpdateEmails,
          });
        }
      })
      .catch(() => { });
    return () => {
      active = false;
    };
  }, []);

  const handleToggleNotif = async (key: 'platformAdminEmails' | 'promotionalEmails' | 'supportUpdateEmails') => {
    const nextValue = !notifPrefs[key];
    setNotifPrefs((prev) => ({ ...prev, [key]: nextValue }));
    setSavingNotifKey(key);
    try {
      await apiClient.put('/users/me/notifications', { [key]: nextValue });
      notification.success('Notification preference updated');
    } catch (err: any) {
      setNotifPrefs((prev) => ({ ...prev, [key]: !nextValue }));
      notification.error(err?.response?.data?.message || 'Failed to update preference');
    } finally {
      setSavingNotifKey(null);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      notification.error('Avatar image must be 2MB or smaller');
      return;
    }
    setIsUploadingAvatar(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res: any = await apiClient.post('/users/me/avatar', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      const avatarUrl = res?.data?.avatarUrl ?? res?.avatarUrl;
      if (avatarUrl) {
        useSessionStore.setState((state) => ({
          ...state,
          user: state.user ? { ...state.user, avatarUrl } : state.user,
        }));
      }
      notification.success('Avatar updated');
    } catch (err: any) {
      notification.error(err?.response?.data?.message || 'Failed to upload avatar');
    } finally {
      setIsUploadingAvatar(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="space-y-6 text-left p-4 sm:p-6 lg:p-8 max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <User className="w-7 h-7 text-accent" />
              Personal Profile
            </h1>
            <p className="text-sm text-muted-foreground mt-1.5">
              Manage your personal information, security settings, and notification preferences.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="md:col-span-1 space-y-6">
            <div className="p-6 bg-card border border-border rounded-xl flex flex-col items-center text-center">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                onChange={handleAvatarUpload}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isUploadingAvatar}
                title="Upload avatar"
                className="relative group w-24 h-24 rounded-full bg-accent/20 text-accent flex items-center justify-center text-3xl font-bold mb-4 overflow-hidden cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50"
              >
                {user?.avatarUrl ? (
                  <img src={user.avatarUrl} alt={user?.name || 'User avatar'} className="w-full h-full object-cover" />
                ) : (
                  user?.name?.charAt(0) || 'U'
                )}
                <span className="absolute inset-0 bg-black/45 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                  <Camera className="w-6 h-6" />
                </span>
              </button>
              <h2 className="text-xl font-bold text-foreground">{user?.name || 'User'}</h2>
              <p className="text-sm text-muted-foreground mb-4">{user?.email || 'user@example.com'}</p>
              <span className="px-3 py-1 bg-primary/10 text-primary text-xs font-semibold rounded-full uppercase tracking-wider">
                {user?.role || 'User'}
              </span>
            </div>
          </div>

          <div className="md:col-span-2 space-y-6">
            <div className="p-6 bg-card border border-border rounded-xl">
              <h3 className="text-lg font-semibold flex items-center gap-2 mb-4">
                <User className="w-5 h-5 text-muted-foreground" /> Personal Information
              </h3>
              <p className="text-sm text-muted-foreground mb-4">
                Basic details about your profile. Update them as needed.
              </p>
              {/* Placeholder for form */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Full Name</label>
                  <div className="p-2 bg-muted/50 border border-border rounded-lg text-sm">{user?.name || 'User Name'}</div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-muted-foreground mb-1">Email Address</label>
                  <div className="p-2 bg-muted/50 border border-border rounded-lg text-sm">{user?.email || 'user@example.com'}</div>
                </div>
              </div>
            </div>

            <div className="p-6 bg-card border border-border rounded-xl">
              <h3 className="text-lg font-semibold flex items-center gap-2 mb-4">
                <Shield className="w-5 h-5 text-muted-foreground" /> Security & Authentication
              </h3>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-4 border border-border rounded-lg">
                  <div className="flex items-center gap-3">
                    <Key className="w-5 h-5 text-accent" />
                    <div>
                      <h4 className="text-sm font-medium">Change Password</h4>
                      <p className="text-xs text-muted-foreground">Update your account password</p>
                    </div>
                  </div>
                  <button className="px-3 py-1.5 text-xs font-medium border border-border rounded-lg hover:bg-muted transition-colors">
                    Update
                  </button>
                </div>

                <div className="flex items-center justify-between p-4 border border-border rounded-lg">
                  <div className="flex items-center gap-3">
                    <Shield className="w-5 h-5 text-green-500" />
                    <div>
                      <h4 className="text-sm font-medium">Two-Factor Authentication</h4>
                      <p className="text-xs text-muted-foreground">Add an extra layer of security</p>
                    </div>
                  </div>
                  <button className="px-3 py-1.5 text-xs font-medium bg-primary text-primary-foreground rounded-lg hover:bg-primary/90 transition-colors">
                    Enable 2FA
                  </button>
                </div>
              </div>
            </div>

            <div className="p-6 bg-card border border-border rounded-xl">
              <h3 className="text-lg font-semibold flex items-center gap-2 mb-4">
                <Bell className="w-5 h-5 text-muted-foreground" /> Notification Preferences
              </h3>
              <p className="text-sm text-muted-foreground">Manage how you receive email alerts and updates.</p>
              <div className="mt-4 space-y-3">
                {[
                  {
                    key: 'platformAdminEmails' as const,
                    title: 'Platform Admin Emails',
                    desc: 'Important announcements, security notices, and platform updates from BillAura Admin.',
                  },
                  {
                    key: 'promotionalEmails' as const,
                    title: 'Promotional & Product Emails',
                    desc: 'New feature releases, tips, and promotional offers.',
                  },
                  {
                    key: 'supportUpdateEmails' as const,
                    title: 'Support Update Emails',
                    desc: 'Replies, status changes, and resolutions for your support requests.',
                  },
                ].map((item) => {
                  const enabled = notifPrefs[item.key];
                  const isSaving = savingNotifKey === item.key;
                  return (
                    <div
                      key={item.key}
                      className="p-4 border border-border rounded-lg flex items-center justify-between gap-4 bg-muted/30"
                    >
                      <div>
                        <h4 className="text-sm font-medium text-foreground">{item.title}</h4>
                        <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={enabled}
                        disabled={isSaving}
                        onClick={() => handleToggleNotif(item.key)}
                        className={`w-11 h-6 rounded-full relative transition-colors shrink-0 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50 ${enabled ? 'bg-primary' : 'bg-muted-foreground/30'
                          } ${isSaving ? 'opacity-60' : ''}`}
                      >
                        <span
                          className={`block w-4 h-4 bg-white rounded-full shadow transition-transform transform ${enabled ? 'translate-x-6' : 'translate-x-1'
                            }`}
                        />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="p-6 bg-card border border-border rounded-xl">
                <h3 className="text-lg font-semibold flex items-center gap-2 mb-4">
                  <Clock className="w-5 h-5 text-muted-foreground" /> Active Sessions
                </h3>
                <p className="text-sm text-muted-foreground">Devices currently logged into your account.</p>
                <div className="mt-4 p-4 border border-border rounded-lg bg-muted/30">
                  <div className="flex justify-between items-center">
                    <div>
                      <h4 className="text-sm font-medium">Current Session (Windows, Chrome)</h4>
                      <p className="text-xs text-muted-foreground mt-0.5">Last active: Just now</p>
                    </div>
                    <span className="text-xs text-green-500 font-semibold px-2 py-1 bg-green-500/10 rounded">Active</span>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
