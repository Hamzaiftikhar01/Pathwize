import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search } from 'lucide-react';
import { AppShell } from '../../app/AppShell.tsx';
import {
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  Modal,
  SkeletonCard,
  useToast,
} from '../../components/ui/index.tsx';
import { api, extractApiError } from '../../lib/api.ts';

interface CatalogCourseRow {
  id: string;
  code: string;
  title: string;
  theoryCredits: number;
  labCredits: number;
  credits: number;
}

export function AdminCoursesPage() {
  const queryClient = useQueryClient();
  const { pushToast } = useToast();

  const [search, setSearch] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CatalogCourseRow | null>(null);

  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [theoryCredits, setTheoryCredits] = useState(3);
  const [labCredits, setLabCredits] = useState(0);

  const coursesQuery = useQuery<CatalogCourseRow[]>({
    queryKey: ['admin-courses'],
    queryFn: async () => {
      const res = await api.get<{ data: CatalogCourseRow[] }>('/admin/courses');
      return res.data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/admin/courses', {
        code: code.trim().toUpperCase(),
        title: title.trim(),
        theoryCredits: Number(theoryCredits),
        labCredits: Number(labCredits),
      });
      return res.data;
    },
    onSuccess: () => {
      pushToast('Course added to department catalog.', 'success');
      setModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const updateMutation = useMutation({
    mutationFn: async () => {
      if (!editing) return;
      const res = await api.patch(`/admin/courses/${editing.id}`, {
        title: title.trim(),
        theoryCredits: Number(theoryCredits),
        labCredits: Number(labCredits),
      });
      return res.data;
    },
    onSuccess: () => {
      pushToast('Catalog course updated.', 'success');
      setModalOpen(false);
      setEditing(null);
      void queryClient.invalidateQueries({ queryKey: ['admin-courses'] });
    },
    onError: (err) => pushToast(extractApiError(err).message, 'error'),
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!coursesQuery.data) return [];
    if (!q) return coursesQuery.data;
    return coursesQuery.data.filter(
      (c) => c.code.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)
    );
  }, [coursesQuery.data, search]);

  const openCreate = () => {
    setEditing(null);
    setCode('');
    setTitle('');
    setTheoryCredits(3);
    setLabCredits(0);
    setModalOpen(true);
  };

  const openEdit = (course: CatalogCourseRow) => {
    setEditing(course);
    setCode(course.code);
    setTitle(course.title);
    setTheoryCredits(course.theoryCredits);
    setLabCredits(course.labCredits);
    setModalOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (editing) {
      updateMutation.mutate();
    } else {
      createMutation.mutate();
    }
  };

  return (
    <AppShell
      eyebrow="Rule Administration"
      title="Department course catalog"
      actions={
        <Button onClick={openCreate}>
          <Plus className="w-4 h-4" aria-hidden="true" />
          Add course
        </Button>
      }
    >
      <div className="space-y-6">
        {coursesQuery.isError && (
          <ErrorBanner
            message={extractApiError(coursesQuery.error).message}
            onRetry={() => void coursesQuery.refetch()}
          />
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:w-80">
            <Search
              className="w-4 h-4 text-[#667085] absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or title…"
              className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#D0D5DD] bg-white text-[14px] text-[#101828] focus:outline-none focus:ring-2 focus:ring-[#0F766E]"
            />
          </div>
          {coursesQuery.data && (
            <span className="font-mono text-[12px] text-[#667085] tabular-nums">
              Showing {filtered.length} of {coursesQuery.data.length} courses
            </span>
          )}
        </div>

        {coursesQuery.isLoading ? (
          <SkeletonCard rows={6} />
        ) : filtered.length === 0 ? (
          <EmptyState
            title="No matching courses"
            description="Adjust your search filter or add a new course to the CS department catalog."
          />
        ) : (
          <Card noPadding>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-[#E4E7EC] bg-[#F9FAFB] text-[12px] font-medium text-[#475467]">
                    <th className="py-3 px-6">Code</th>
                    <th className="py-3 px-4">Course title</th>
                    <th className="py-3 px-4 text-right">Theory</th>
                    <th className="py-3 px-4 text-right">Lab</th>
                    <th className="py-3 px-4 text-right">Total CH</th>
                    <th className="py-3 px-6 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4E7EC] text-[14px]">
                  {filtered.map((course) => (
                    <tr key={course.id} className="hover:bg-[#F9FAFB]">
                      <td className="py-3 px-6 font-mono font-semibold text-[#101828] whitespace-nowrap">
                        {course.code}
                      </td>
                      <td className="py-3 px-4 text-[#344054]">{course.title}</td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#667085]">
                        {course.theoryCredits}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-[#667085]">
                        {course.labCredits}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#101828]">
                        {course.credits}
                      </td>
                      <td className="py-3 px-6 text-right">
                        <Button variant="ghost" size="sm" onClick={() => openEdit(course)}>
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          Edit
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.code}` : 'Add catalog course'}
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="course-code"
              className="block text-[13px] font-medium text-[#344054] mb-1"
            >
              Course code
            </label>
            <input
              id="course-code"
              type="text"
              required
              disabled={Boolean(editing)}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. CSC305"
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px] disabled:bg-[#F2F4F7]"
            />
          </div>
          <div>
            <label
              htmlFor="course-title"
              className="block text-[13px] font-medium text-[#344054] mb-1"
            >
              Course title
            </label>
            <input
              id="course-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Distributed Systems"
              className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] text-[14px]"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="course-theory"
                className="block text-[13px] font-medium text-[#344054] mb-1"
              >
                Theory credits
              </label>
              <input
                id="course-theory"
                type="number"
                min={0}
                max={6}
                required
                value={theoryCredits}
                onChange={(e) => setTheoryCredits(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
            <div>
              <label
                htmlFor="course-lab"
                className="block text-[13px] font-medium text-[#344054] mb-1"
              >
                Lab credits
              </label>
              <input
                id="course-lab"
                type="number"
                min={0}
                max={3}
                required
                value={labCredits}
                onChange={(e) => setLabCredits(Number(e.target.value))}
                className="w-full h-10 px-3 rounded-[10px] border border-[#D0D5DD] font-mono text-[14px]"
              />
            </div>
          </div>
          <div className="text-[12px] font-mono text-[#667085]">
            Total credits: <strong className="text-[#101828]">{theoryCredits + labCredits} CH</strong>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending || updateMutation.isPending}
            >
              {editing ? 'Save changes' : 'Create course'}
            </Button>
          </div>
        </form>
      </Modal>
    </AppShell>
  );
}
