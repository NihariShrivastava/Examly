import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Search, Download, Eye, FolderOpen, ExternalLink } from 'lucide-react';
import { format } from 'date-fns';
import { motion } from 'framer-motion';
import { apiFetch, fetchProtectedBlob } from '../../lib/api';
import { queryKeys } from '../../lib/queryKeys';
import { Button, Card, Badge, Input, Skeleton, EmptyState, ErrorState, Modal } from '../../components/ui/Primitives';
import { downloadBlob } from '../../lib/utils';

const FILE_ICONS: Record<string, string> = {
  pdf: '📄', doc: '📝', docx: '📝', ppt: '📊', pptx: '📊', xls: '📈', xlsx: '📈',
  jpg: '🖼️', jpeg: '🖼️', png: '🖼️', mp4: '🎬', zip: '📦', link: '🔗',
};

export function StudentMaterialsPage() {
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [previewItem, setPreviewItem] = useState<any>(null);

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: queryKeys.materials.list({ search, subject }),
    queryFn: () =>
      apiFetch<{ materials: any[] }>(
        `/api/materials?search=${encodeURIComponent(search)}&subject=${encodeURIComponent(subject)}`,
      ),
    placeholderData: (p) => p,
  });

  const materials = data?.materials ?? [];
  const subjects = Array.from(new Set(materials.map((m) => m.subject).filter(Boolean)));

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[var(--color-text-primary)]">Study Materials</h1>
        <p className="text-sm text-[var(--color-text-secondary)] mt-0.5">
          Notes, formula sheets, RC passages, and practice sets shared by your mentor
        </p>
      </div>

      <Card className="p-4">
        <div className="flex flex-wrap gap-3">
          <div className="relative flex-1 min-w-48">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-text-secondary)]" />
            <Input
              className="pl-9"
              placeholder="Search by title, topic, description…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select
            className="px-3 py-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] text-sm"
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
          >
            <option value="">All Subjects</option>
            {subjects.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </Card>

      {isError ? (
        <ErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-40 rounded-2xl" />)}
        </div>
      ) : materials.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-8 w-8" />}
          title="No study materials found"
          description="Materials uploaded for your batch will appear here"
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {materials.map((mat, i) => {
            const fileUrl = mat.r2Key ? `/api/files/object/${mat.r2Key}` : mat.externalUrl;
            const isPdf = mat.fileType?.includes('pdf') || mat.r2Key?.toLowerCase().endsWith('.pdf');
            return (
              <motion.div
                key={mat.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
              >
                <Card className="p-5 flex flex-col gap-3 h-full hover:shadow-lg transition-shadow">
                  <div className="flex items-start gap-3">
                    <div className="text-2xl">
                      {FILE_ICONS[mat.fileType?.toLowerCase()] || (isPdf ? '📄' : '📁')}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-[var(--color-text-primary)] line-clamp-2">
                        {mat.title}
                      </h3>
                      <div className="flex flex-wrap gap-1.5 mt-1">
                        {mat.subject && <Badge variant="neutral">{mat.subject}</Badge>}
                        {mat.topic && <Badge variant="info">{mat.topic}</Badge>}
                      </div>
                    </div>
                  </div>
                  {mat.description && (
                    <p className="text-xs text-[var(--color-text-secondary)] line-clamp-2">
                      {mat.description}
                    </p>
                  )}
                  <div className="mt-auto pt-3 border-t border-[var(--color-border)] flex items-center justify-between gap-2">
                    <span className="text-xs text-[var(--color-text-muted)]">
                      {mat.createdAt ? format(new Date(mat.createdAt), 'dd MMM yyyy') : ''}
                    </span>
                    <div className="flex gap-1.5">
                      {isPdf && mat.r2Key && (
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={async () => {
                            try {
                              const blob = await fetchProtectedBlob(`/api/files/object/${mat.r2Key}`);
                              const url = URL.createObjectURL(blob);
                              setPreviewItem({ ...mat, fileUrl: url });
                            } catch (e: any) {
                              toast.error(e.message || 'Failed to preview');
                            }
                          }}
                        >
                          <Eye className="h-3.5 w-3.5 mr-1" /> Preview
                        </Button>
                      )}
                      {mat.r2Key ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={async () => {
                            try {
                              const blob = await fetchProtectedBlob(`/api/files/object/${mat.r2Key}`);
                              const ext = mat.fileType && !mat.fileType.includes('/') ? mat.fileType : 'file';
                              downloadBlob(blob, `${mat.title}.${ext}`);
                            } catch (e: any) {
                              toast.error(e.message || 'Download failed');
                            }
                          }}
                        >
                          <Download className="h-3.5 w-3.5 mr-1" /> Download
                        </Button>
                      ) : mat.externalUrl ? (
                        <a href={mat.externalUrl} target="_blank" rel="noopener noreferrer">
                          <Button size="sm" variant="secondary">
                            <ExternalLink className="h-3.5 w-3.5 mr-1" /> Open
                          </Button>
                        </a>
                      ) : null}
                    </div>
                  </div>
                </Card>
              </motion.div>
            );
          })}
        </div>
      )}

      <Modal open={!!previewItem} onClose={() => setPreviewItem(null)} title={previewItem?.title || 'Preview'} maxWidth="max-w-4xl">
        {previewItem?.fileUrl && (
          <iframe
            src={previewItem.fileUrl}
            title={previewItem.title}
            className="w-full h-[70vh] rounded-xl border border-[var(--color-border)]"
          />
        )}
      </Modal>
    </div>
  );
}
