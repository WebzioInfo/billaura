import React, { useState } from 'react';
import { Card, CardHeader, CardTitle, CardContent } from '../../shared/components/ui/Card';
import { Button } from '../../shared/components/ui/Button';
import { IconDownload as Download, IconRefresh as RefreshCw, IconDatabase as Database, IconArchive as Archive } from '@tabler/icons-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiClient as api } from '../../core/api/apiClient';
import { format } from 'date-fns';
import { DataTable } from '../../shared/components/ui/data-table/DataTable';

export const BackupRestoreCenter = () => {
  const queryClient = useQueryClient();
  const [isBackupModalOpen, setIsBackupModalOpen] = useState(false);

  const { data: backups = [], isLoading, isError, refetch } = useQuery({
    queryKey: ['backups'],
    queryFn: async () => {
      const result = await api.get('/backups/history');
      const rows = result?.data ?? result;
      if (!Array.isArray(rows)) throw new Error('Invalid backup history');
      return rows;
    },
    retry: false,
    refetchInterval: query => query.state.data?.some(job => job.status === 'RUNNING') ? 5000 : false,
  });

  const requestBackup = useMutation({
    mutationFn: (type: string) => api.post('/backups/request', { type, isPlatform: false }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['backups'] });
      setIsBackupModalOpen(false);
    }
  });

  const download = useMutation({
    mutationFn: async (id: string) => {
      const file = await api.get<Blob>('/backups/download/' + encodeURIComponent(id), { responseType: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(file);
      link.download = 'Backup-' + id + '.zip';
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    },
  });

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const columns = [
    { header: 'Backup Name', accessorKey: 'name' },
    { header: 'Type', accessorKey: 'type' },
    { 
      header: 'Status', 
      accessorKey: 'status',
      cell: ({ row }: any) => {
        const s = row.original.status;
        if (s === 'RUNNING') return (
          <div className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 animate-spin text-blue-500" />
            <span className="text-blue-500 font-medium">{row.original.progress}%</span>
          </div>
        );
        if (s === 'COMPLETED') return <span className="text-green-600 font-medium">Completed</span>;
        if (s === 'FAILED') return <span className="text-red-600 font-medium">Failed</span>;
        return <span>{s}</span>;
      }
    },
    { 
      header: 'Date', 
      accessorKey: 'createdAt',
      cell: ({ row }: any) => format(new Date(row.original.createdAt), 'dd MMM yyyy, HH:mm')
    },
    { 
      header: 'Size', 
      accessorKey: 'sizeBytes',
      cell: ({ row }: any) => formatBytes(Number(row.original.sizeBytes))
    },
    {
      header: 'Actions',
      id: 'actions',
      cell: ({ row }: any) => (
        <div className="flex items-center gap-2">
          <Button 
            variant="ghost" 
            size="sm"
            aria-label="Download backup"
            disabled={row.original.status !== 'COMPLETED' || download.isPending}
            onClick={() => download.mutate(row.original.id)}
          >
            <Download className="h-4 w-4" />
          </Button>
        </div>
      )
    }
  ];

  return (
    <div className="space-y-6 max-w-7xl mx-auto p-6">
      <div className="flex flex-wrap gap-4 justify-between items-center">
        <div>
          <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2">
            <Database className="h-8 w-8 text-primary" />
            Backups
          </h1>
          <p className="text-muted-foreground mt-1">Create and download backups for this organization.</p>
        </div>
        <Button onClick={() => setIsBackupModalOpen(true)} className="gap-2">
          <Archive className="h-4 w-4" />
          Create Backup
        </Button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Active Job Tracker */}
        {backups.some((b: any) => b.status === 'RUNNING') && (
          <Card className="md:col-span-2 border-blue-200 shadow-sm relative overflow-hidden">
            <div 
              className="absolute top-0 left-0 h-1 bg-blue-500 transition-all duration-500 ease-out" 
              style={{ width: `${backups.find((b:any) => b.status === 'RUNNING')?.progress || 0}%` }} 
            />
            <CardHeader className="pb-2">
              <CardTitle className="text-lg">Backup in Progress...</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="flex items-center justify-between text-sm text-muted-foreground">
                <span>Preparing backup…</span>
                <span className="font-medium text-foreground">{backups.find((b:any) => b.status === 'RUNNING')?.progress}% Complete</span>
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Backup History</CardTitle>
        </CardHeader>
        <CardContent>
          {download.isError && <p role="alert" className="text-red-700">Unable to download the backup.</p>}
          <DataTable
            isLoading={isLoading}
            error={isError ? 'Unable to load backup history.' : null}
            onRetry={() => void refetch()}
            columns={columns}
            data={backups}
            searchKey="name"
          />
        </CardContent>
      </Card>

      {/* Basic Modal for brevity, in prod use Dialog component */}
      {isBackupModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <Card className="w-full max-w-md">
            <CardHeader>
              <CardTitle>Create New Backup</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm text-muted-foreground">Select the type of backup you wish to initiate.</p>
              
              {requestBackup.isError && <p role="alert" className="text-red-700">Unable to start the backup.</p>}
              <div className="space-y-2">
                <Button variant="outline" className="w-full justify-start text-left h-auto py-3" disabled={requestBackup.isPending} onClick={() => requestBackup.mutate('FULL')}>
                  <div>
                    <div className="font-semibold">Full Backup</div>
                    <div className="text-xs text-muted-foreground font-normal">All modules, transactions, and master data.</div>
                  </div>
                </Button>
                <Button variant="outline" className="w-full justify-start text-left h-auto py-3" disabled={requestBackup.isPending} onClick={() => requestBackup.mutate('TRANSACTIONS')}>
                  <div>
                    <div className="font-semibold">Transactions Only</div>
                    <div className="text-xs text-muted-foreground font-normal">Only financial and inventory transactions.</div>
                  </div>
                </Button>
              </div>

              <div className="flex justify-end gap-2 mt-6">
                <Button variant="ghost" onClick={() => setIsBackupModalOpen(false)}>Cancel</Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};
