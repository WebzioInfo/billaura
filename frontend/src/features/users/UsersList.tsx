import React, { useState } from 'react';
import { useWatch, useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import notification from '@/core/services/NotificationService';
import { IconUsers as Users, IconSearch as Search, IconPlus as Plus, IconEdit as Edit2, IconTrash as Trash2, IconMail as Mail, IconLoader2 as Loader2, IconShield as Shield } from '@tabler/icons-react';
import { apiClient } from '../../core/api/apiClient';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { DeleteDialog, SearchableSelect } from '../../shared/components/ui';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../shared/components/ui/Table';
import { StatusBadge } from '../../shared/components/ui/StatusBadge';
import { useNavigate } from 'react-router-dom';

const userSchema = z.object({
  email: z.string().email('Invalid email address'),
  name: z.string().min(2, 'Name must be at least 2 characters'),
  role: z.enum(['ADMIN', 'MANAGER', 'USER', 'CUSTOM']),
  customRoleId: z.string().optional(),
});

type UserFormValues = z.infer<typeof userSchema>;

interface UserData {
  id: string;
  name: string;
  email: string;
  isActive: boolean;
  emailVerified: boolean;
}

interface CustomRole {
  id: string;
  name: string;
}

interface CompanyUser {
  userId: string;
  companyId: string;
  role: string;
  customRoleId: string | null;
  user: UserData;
  customRole: CustomRole | null;
}

export const UsersList = () => {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingUserId, setEditingUserId] = useState<string | null>(null);

  const { register, handleSubmit, reset, control, formState: { errors } } = useForm<UserFormValues>({
    resolver: zodResolver(userSchema),
    defaultValues: {
      email: '',
      name: '',
      role: 'USER',
      customRoleId: '',
    }
  });

  const selectedRole = useWatch({ control, name: 'role' });

  const { data: users = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['users'],
    queryFn: async () => {
      const response = await apiClient.get<{data?: CompanyUser[]} | CompanyUser[]>('/users');
      // Handle axios response wrapper
      if (response && 'data' in response && Array.isArray(response.data)) {
        return response.data;
      }
      if (Array.isArray(response)) {
        return response;
      }
      return [];
    }
  });

  const { data: roles = [] } = useQuery({
    queryKey: ['roles'],
    queryFn: async () => {
      const response = await apiClient.get<any>('/roles');
      if (response && 'data' in response && Array.isArray(response.data)) {
        return response.data;
      }
      if (Array.isArray(response)) return response;
      return [];
    }
  });

  const queryClient = useQueryClient();

  const mutation = useMutation({
    mutationFn: async (values: UserFormValues) => {
      if (editingUserId) {
        return apiClient.put(`/users/${editingUserId}/role`, {
          role: values.role,
          customRoleId: values.role === 'CUSTOM' ? values.customRoleId : undefined
        });
      } else {
        return apiClient.post('/users/invite', values);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      notification.success(editingUserId ? 'User role updated successfully' : 'User invited successfully');
      setIsModalOpen(false);
    },
    onError: (err: any) => {
      const msg = err.response?.data?.error || err.response?.data?.message || 'Action failed';
      notification.error(msg);
    }
  });

  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      return apiClient.delete(`/users/${userId}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      notification.success('User removed successfully');
    },
    onError: (err: any) => {
      notification.error(err.response?.data?.error || err.response?.data?.message || 'Failed to remove user');
    }
  });

  const openAddModal = () => {
    navigate('/users/new');
  };

  const openEditModal = (user: CompanyUser) => {
    reset({
      email: user.user.email,
      name: user.user.name,
      role: user.role as any,
      customRoleId: user.customRoleId || '',
    });
    setEditingUserId(user.userId);
    setIsModalOpen(true);
  };

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  const filteredUsers = users.filter((u) => {
    const searchLower = searchQuery.toLowerCase();
    return (
      u.user.name?.toLowerCase().includes(searchLower) ||
      u.user.email?.toLowerCase().includes(searchLower) ||
      u.role?.toLowerCase().includes(searchLower)
    );
  });

  const onSubmit = (values: UserFormValues) => {
    mutation.mutate(values);
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-6">
        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <input
            type="text"
            aria-label="Search users"
            placeholder="Search by name, email or role"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-4 py-2 bg-background border border-slate-300 rounded-lg text-sm text-slate-900 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-200"
          />
        </div>
        <button
          onClick={openAddModal}
          className="bg-primary text-primary-foreground hover:bg-primary/90 px-4 py-2 rounded-lg text-sm font-semibold flex items-center gap-2 shadow-sm whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Add User
        </button>
      </div>

      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>User</TableHead>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead className="text-center">Status</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {isLoading ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                <div className="flex justify-center items-center gap-2">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>Loading users...</span>
                </div>
              </TableCell>
            </TableRow>
          ) : isError ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-slate-700">
                <p role="alert">Unable to load users.</p>
                <button type="button" onClick={() => void refetch()} className="mt-2 font-medium text-blue-700 hover:underline">
                  Try again
                </button>
              </TableCell>
            </TableRow>
          ) : filteredUsers.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                <Users className="w-8 h-8 mx-auto mb-2 opacity-50" />
                <p>No users found</p>
              </TableCell>
            </TableRow>
          ) : (
            filteredUsers.map((item) => (
              <TableRow key={item.userId}>
                <TableCell className="font-medium text-foreground">
                  {item.user.name}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    <Mail className="w-3.5 h-3.5 opacity-60" />
                    {item.user.email}
                  </div>
                </TableCell>
                <TableCell>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-xs font-medium bg-neutral-100 dark:bg-neutral-800 text-foreground">
                    <Shield className="w-3 h-3 opacity-60" />
                    {item.role === 'CUSTOM' ? item.customRole?.name : item.role}
                  </span>
                </TableCell>
                <TableCell className="text-center">
                  <StatusBadge status={item.user.isActive ? 'active' : 'inactive'} />
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <button
                      onClick={() => openEditModal(item)}
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground hover:bg-[#EAEAEA] dark:hover:bg-neutral-800 transition-colors"
                      title="Edit Role"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => setDeleteConfirmId(item.userId)}
                      className="w-7 h-7 inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 transition-colors"
                      title="Remove User"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      {isModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-card rounded-xl shadow-xl w-full max-w-md overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 border-b border-border bg-muted/30">
              <h2 className="text-lg font-semibold text-foreground">
                {editingUserId ? 'Update User Role' : 'Invite User'}
              </h2>
            </div>
            
            <div className="p-6 overflow-y-auto">
              <form id="user-form" onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Email Address *</label>
                  <input
                    type="email"
                    {...register('email')}
                    disabled={!!editingUserId} // Cannot change email of existing user here
                    className="w-full px-3 py-2 bg-background border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:opacity-50"
                  />
                  {errors.email && <p className="text-xs text-destructive mt-1">{errors.email.message}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Full Name *</label>
                  <input
                    type="text"
                    {...register('name')}
                    disabled={!!editingUserId} // Name tied to global user, shouldn't change here easily
                    className="w-full px-3 py-2 bg-background border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/50 disabled:opacity-50"
                  />
                  {errors.name && <p className="text-xs text-destructive mt-1">{errors.name.message}</p>}
                </div>

                <div>
                  <label className="block text-sm font-medium text-foreground mb-1">Role *</label>
                  <select
                    {...register('role')}
                    className="w-full px-3 py-2 bg-background border border-input rounded-lg text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-accent/50"
                  >
                    <option value="USER">User (Standard)</option>
                    <option value="MANAGER">Manager</option>
                    <option value="ADMIN">Admin (Full Access)</option>
                    <option value="CUSTOM">Custom Role</option>
                  </select>
                </div>

                {selectedRole === 'CUSTOM' && (
                  <div>
                    <Controller
                      name="customRoleId"
                      control={control}
                      render={({ field }) => (
                        <SearchableSelect
                          label="Custom Role *"
                          placeholder="Select Custom Role..."
                          searchPlaceholder="Search custom role..."
                          value={field.value || ''}
                          onChange={(val: string) => field.onChange(val)}
                          options={roles}
                          mapOption={(r: any) => ({ label: r.name, value: r.id })}
                          clearable
                        />
                      )}
                    />
                    {errors.customRoleId && <p className="text-xs text-destructive mt-1">{errors.customRoleId.message}</p>}
                  </div>
                )}
              </form>
            </div>
            
            <div className="px-6 py-4 border-t border-border bg-muted/30 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="user-form"
                disabled={mutation.isPending}
                className="bg-primary text-primary-foreground hover:bg-primary/90 px-4 py-2 rounded-lg text-sm font-semibold shadow-sm flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                {mutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingUserId ? 'Update Role' : 'Send Invite'}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteConfirmId && (
        <DeleteDialog
          isOpen={true}
          onClose={() => setDeleteConfirmId(null)}
          onConfirm={async () => {
            if (deleteConfirmId) {
              await deleteMutation.mutateAsync(deleteConfirmId);
              setDeleteConfirmId(null);
            }
          }}
          entityName="User"
          warningText="They will lose access to all company data immediately."
        />
      )}
    </div>
  );
};
