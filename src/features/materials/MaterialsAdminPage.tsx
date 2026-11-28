import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Upload, FileText, Trash2, Download, Eye, Search, Filter, FolderOpen } from 'lucide-react';
import { motion } from 'framer-motion';
import { format } from 'date-fns';
import { apiFetch, fetchProtectedBlob, uploadFileToR2 } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, ErrorState, Modal } from '../../components/ui/Primitives';
import { cn, downloadBlob } from '../../lib/utils';

const FILE_ICONS: Record<string, string> = {
  pdf: '📄', doc: '📝', docx: '📝', ppt: '📊', pptx: '📊', xls: '📈', xlsx: '📈',
  jpg: '🖼️', jpeg: '🖼️', png: '🖼️', mp4: '🎬', zip: '📦',
};

function getFileIcon(filename: string) {
  const ext = filename.split('.').pop()?.toLowerCase() || '';
  return FILE_ICONS[ext] || '📁';
}

export function MaterialsAdminPage() {
  const qc = useQueryClient();
  const [uploadOpen, setUploadOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadForm, setUploadForm] = useState({ title: '', subject: '', topic: '', description: '', batchIds: [] as string[], file: null as File | null });

  const { data: batches } = useQuery({ queryKey: queryKeys.batches.list(), queryFn: () => apiFetch('/api/batches') });

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.materials.list({ search, subject: subjectFilter }),
    queryFn: () => apiFetch(`/api/materials?search=${encodeURIComponent(search)}&subject=${encodeURIComponent(subjectFilter)}&page=1&limit=50`),
    placeholderData: (p) => p,
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiFetch(`/api/materials/${id}`, { method: 'DELETE' }),
    onSuccess: () => { toast.success('Material deleted'); qc.invalidateQueries({ queryKey: queryKeys.materials.all }); },
    onError: (e: any) => toast.error(e.message || 'Failed to delete'),
  });

  const handleUpload = async () => {
    if (!uploadForm.file || !uploadForm.title.trim()) return;
    setUploading(true);
    try {
      const uploaded = await uploadFileToR2(uploadForm.file, 'materials');
      const ext = uploadForm.file.name.split('.').pop()?.toLowerCase() || 'file';
      const targetBatches = uploadForm.batchIds.length > 0 ? uploadForm.batchIds : [null];

      for (const batchId of targetBatches) {
        await apiFetch('/api/materials', {
          method: 'POST',
          body: JSON.stringify({
            title: uploadForm.title.trim(),
            subject: uploadForm.subject.trim() || 'General',
            topic: uploadForm.topic.trim() || 'General',
            description: uploadForm.description.trim(),
            r2Key: uploaded.key,
            fileSize: uploaded.size,
            fileType: ext,
            batchId,
          }),
        });
      }
      toast.success('Material uploaded');
      qc.invalidateQueries({ queryKey: queryKeys.materials.all });
      setUploadOpen(false);
      setUploadForm({ title: '', subject: '', topic: '', description: '', batchIds: [], file: null });
    } catch (e: any) {
      toast.error(e.message || 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const materials = data?.materials || [];

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Study Materials</h1>
          <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">{materials.length} files uploaded</p>
        </div>
        <Button size="sm" onClick={() => setUploadOpen(true)}>
          <Upload className="h-4 w-4 mr-2" /> Upload Material
        </Button>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)]" />
            <Input className="pl-9" placeholder="Search materials…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Input placeholder="Filter by subject…" value={subjectFilter} onChange={(e) => setSubjectFilter(e.target.value)} className="w-48" />
        </div>
      </Card>

      {isError ? <ErrorState onRetry={refetch} /> : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-32 rounded-2xl" />)}
        </div>
      ) : materials.length === 0 ? (
        <EmptyState icon={<FolderOpen className="h-8 w-8" />} title="No materials yet" description="Upload study materials for students" action={<Button onClick={() => setUploadOpen(true)}><Upload className="h-4 w-4 mr-2" />Upload</Button>} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {materials.map((mat: any, i: number) => (
            <motion.div key={mat.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Card className="p-4 hover:shadow-lg transition-shadow group flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <div className="text-2xl">{getFileIcon(mat.r2Key || mat.fileType || '')}</div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-medium text-[var(--color-text-primary)] line-clamp-2">{mat.title}</h3>
                    <p className="text-xs text-[var(--color-text-secondary)] mt-0.5">{mat.batchName || 'All Batches'}</p>
                  </div>
                </div>
                {mat.subject && <Badge variant="neutral" className="self-start">{mat.subject}{mat.topic ? ` · ${mat.topic}` : ''}</Badge>}
                <div className="flex items-center justify-between mt-auto text-xs text-[var(--color-text-muted)]">
                  <span>{mat.createdAt ? format(new Date(mat.createdAt), 'dd MMM yyyy') : ''}</span>
                  <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                    {mat.r2Key && (
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            const blob = await fetchProtectedBlob(`/api/files/object/${mat.r2Key}`);
                            const ext = mat.fileType && !mat.fileType.includes('/') ? mat.fileType : 'file';
                            if (ext === 'pdf' || ['png', 'jpg', 'jpeg', 'webp'].includes(ext)) {
                              const url = URL.createObjectURL(blob);
                              window.open(url, '_blank', 'noopener,noreferrer');
                            } else {
                              downloadBlob(blob, `${mat.title}.${ext}`);
                            }
                          } catch (e: any) {
                            toast.error(e.message || 'Failed to open file');
                          }
                        }}
                        className="p-1.5 rounded-lg hover:bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] hover:text-indigo-500 cursor-pointer"
                        title="View / Download"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button onClick={() => { if (confirm('Delete this material?')) deleteMutation.mutate(mat.id); }} className="p-1.5 rounded-lg hover:bg-[var(--color-surface-elevated)] text-[var(--color-text-secondary)] hover:text-red-500">
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Upload Study Material">
        <div className="space-y-4">
          <div className="border-2 border-dashed border-[var(--color-border)] rounded-xl p-6 text-center">
            {uploadForm.file ? (
              <div>
                <div className="text-3xl mb-2">{getFileIcon(uploadForm.file.name)}</div>
                <p className="text-sm font-medium">{uploadForm.file.name}</p>
                <p className="text-xs text-[var(--color-text-secondary)]">{(uploadForm.file.size / 1024 / 1024).toFixed(2)} MB</p>
              </div>
            ) : (
              <div>
                <Upload className="h-8 w-8 mx-auto mb-2 text-[var(--color-text-secondary)]" />
                <p className="text-sm text-[var(--color-text-secondary)]">Drop a file or click to browse</p>
              </div>
            )}
            <input type="file" className="hidden" id="mat-upload" onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                setUploadForm(f => ({ ...f, file, title: f.title || file.name.replace(/\.[^.]+$/, '') }));
              }
            }} />
            <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => document.getElementById('mat-upload')?.click()}>
              {uploadForm.file ? 'Change File' : 'Choose File'}
            </Button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 space-y-1"><label className="text-sm font-medium">Title *</label><Input value={uploadForm.title} onChange={(e) => setUploadForm(f => ({ ...f, title: e.target.value }))} placeholder="Material title" /></div>
            <div className="space-y-1"><label className="text-sm font-medium">Subject</label><Input value={uploadForm.subject} onChange={(e) => setUploadForm(f => ({ ...f, subject: e.target.value }))} placeholder="VARC, Quant…" /></div>
            <div className="space-y-1"><label className="text-sm font-medium">Topic</label><Input value={uploadForm.topic} onChange={(e) => setUploadForm(f => ({ ...f, topic: e.target.value }))} placeholder="Reading Comprehension…" /></div>
            <div className="col-span-2 space-y-1">
              <label className="text-sm font-medium">Visible to Batches</label>
              <div className="flex flex-wrap gap-2 p-2 border border-[var(--color-border)] rounded-lg">
                {batches?.batches?.map((b: any) => (
                  <label key={b.id} className="flex items-center gap-1.5 cursor-pointer text-sm">
                    <input type="checkbox" checked={uploadForm.batchIds.includes(b.id)} onChange={(e) => setUploadForm(f => ({ ...f, batchIds: e.target.checked ? [...f.batchIds, b.id] : f.batchIds.filter(id => id !== b.id) }))} className="rounded accent-indigo-500" />
                    {b.name}
                  </label>
                ))}
                {(!batches?.batches?.length) && <span className="text-xs text-[var(--color-text-muted)]">No batches. Leave empty for all students.</span>}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-3">
            <Button variant="ghost" onClick={() => setUploadOpen(false)}>Cancel</Button>
            <Button loading={uploading} disabled={!uploadForm.file || !uploadForm.title} onClick={handleUpload}>Upload</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
