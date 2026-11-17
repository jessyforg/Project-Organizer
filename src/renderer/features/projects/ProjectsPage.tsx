import { useState } from 'react';
import {
  CopyPlus,
  Folder as FolderIcon,
  FolderKanban,
  FolderPlus,
  LayoutTemplate,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-react';
import type { Folder, ProjectListItem } from '@shared/domain';
import { useInvalidate, useQuery } from '../../app/data';
import { useFeatures } from '../../app/features';
import { useNavigation } from '../../app/navigation';
import { useToast } from '../../app/toasts';
import { FolderNameDialog } from '../../components/FolderNameDialog';
import {
  ConfirmDialog,
  EmptyState,
  ErrorNotice,
  Loading,
  MenuButton,
  PageHeader,
  ProgressMeter,
  Swatch,
} from '../../components/ui';
import { formatDate, localToday } from '../../lib/format';
import { ItemIcon } from '../looks/ItemIcon';
import { NewFromTemplateDialog, TemplatesDialog } from '../templates/TemplateDialogs';
import { ProjectDialog } from './ProjectDialog';
import { useProjectMenu } from './useProjectMenu';

export function ProjectsPage() {
  const [showArchived, setShowArchived] = useState(false);
  const isOn = useFeatures();
  const [fromTemplate, setFromTemplate] = useState(false);
  const [managingTemplates, setManagingTemplates] = useState(false);
  const [creating, setCreating] = useState(false);
  const [folderDialog, setFolderDialog] = useState<{ folder?: Folder } | null>(null);
  const [deleting, setDeleting] = useState<Folder | null>(null);
  const invalidate = useInvalidate();
  const toast = useToast();
  const projects = useQuery(`projects:${showArchived}`, () =>
    window.api.projects.list({ includeArchived: showArchived }),
  );
  const folders = useQuery('folders', () => window.api.folders.list());

  const deleteFolder = async () => {
    if (!deleting) return;
    const result = await window.api.folders.delete({ id: deleting.id });
    setDeleting(null);
    invalidate();
    if (!result.ok) toast({ message: result.error.message, tone: 'error' });
  };

  const all = (projects.data ?? []).filter((p) => !p.isInbox);
  const groups: { folder: Folder | null; projects: ProjectListItem[] }[] = [
    ...(folders.data ?? []).map((folder) => ({
      folder,
      projects: all.filter((p) => p.folderId === folder.id),
    })),
    { folder: null, projects: all.filter((p) => p.folderId === null) },
  ];

  return (
    <div className="page">
      <PageHeader
        title="Projects"
        description="Group projects into folders. Open a project to see its tasks, board, and notes."
        actions={
          <>
            <label className="chip">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
              />
              Show archived
            </label>
            <button type="button" className="btn" onClick={() => setFolderDialog({})}>
              <FolderPlus aria-hidden /> New folder
            </button>
            {isOn('templates') && (
              <>
                <button type="button" className="btn" onClick={() => setManagingTemplates(true)}>
                  <LayoutTemplate aria-hidden /> Templates…
                </button>
                <button type="button" className="btn" onClick={() => setFromTemplate(true)}>
                  <CopyPlus aria-hidden /> New from template
                </button>
              </>
            )}
            <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
              <Plus aria-hidden /> New project
            </button>
          </>
        }
      />
      {projects.error && <ErrorNotice error={projects.error} onRetry={projects.reload} />}
      {projects.loading && !projects.data && <Loading />}
      {projects.data && all.length === 0 && (
        <div className="panel">
          <EmptyState
            icon={FolderKanban}
            title="No projects yet."
            action={
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                Create a project
              </button>
            }
          >
            Tasks you add without a project go to the Inbox.
          </EmptyState>
        </div>
      )}
      {all.length > 0 &&
        groups.map(({ folder, projects: items }) =>
          folder === null && items.length === 0 ? null : (
            <section
              key={folder?.id ?? 'none'}
              className="section"
              aria-label={folder?.name ?? 'No folder'}
            >
              <div className="section__header">
                <div className="section__title">
                  <FolderIcon aria-hidden width={16} height={16} className="muted" />
                  <h2>{folder?.name ?? 'No folder'}</h2>
                  <span className="count">{items.length}</span>
                </div>
                {folder && (
                  <MenuButton
                    label={`Actions for folder ${folder.name}`}
                    items={[
                      {
                        label: 'Rename folder',
                        icon: Pencil,
                        onSelect: () => setFolderDialog({ folder }),
                      },
                      {
                        label: 'Delete folder',
                        icon: Trash2,
                        danger: true,
                        onSelect: () => setDeleting(folder),
                      },
                    ]}
                  />
                )}
              </div>
              {items.length === 0 ? (
                <p className="muted small">No projects in this folder.</p>
              ) : (
                <ProjectRows projects={items} />
              )}
            </section>
          ),
        )}
      <ProjectDialog open={creating} onClose={() => setCreating(false)} />
      <NewFromTemplateDialog open={fromTemplate} onClose={() => setFromTemplate(false)} />
      <TemplatesDialog open={managingTemplates} onClose={() => setManagingTemplates(false)} />
      <FolderNameDialog
        state={folderDialog && { name: folderDialog.folder?.name }}
        onSave={(name) =>
          folderDialog?.folder
            ? window.api.folders.rename({ id: folderDialog.folder.id, name })
            : window.api.folders.create({ name })
        }
        onClose={() => setFolderDialog(null)}
      />
      <ConfirmDialog
        open={deleting !== null}
        title={`Delete the folder “${deleting?.name ?? ''}”?`}
        body="Its projects are kept and move to “No folder”."
        confirmLabel="Delete folder"
        danger
        onCancel={() => setDeleting(null)}
        onConfirm={() => void deleteFolder()}
      />
    </div>
  );
}

function ProjectRows({ projects }: { projects: ProjectListItem[] }) {
  const { navigate } = useNavigation();
  const isOn = useFeatures();
  const menu = useProjectMenu();
  const today = localToday();
  return (
    <>
      <ul className="project-list">
        {projects.map((p) => (
          <li key={p.id} className="project-row">
            {p.icon && isOn('looks') ? <ItemIcon value={p.icon} /> : <Swatch color={p.color} />}
            <div className="project-row__main">
              <div className="project-row__name">
                <button
                  type="button"
                  className="link"
                  title={p.name}
                  onClick={() => navigate({ name: 'project', id: p.id })}
                  {...menu.bind(p)}
                >
                  {p.name}
                </button>
                {p.archivedAt && <span className="label">Archived</span>}
                {p.status === 'completed' && (
                  <span className="label label--success">Completed</span>
                )}
              </div>
              {p.description && <span className="project-row__description">{p.description}</span>}
            </div>
            <ProgressMeter progress={p.progress} label={`${p.name} progress`} />
            <span className="project-row__date">
              {p.targetDate ? `Target ${formatDate(p.targetDate, today)}` : ''}
            </span>
          </li>
        ))}
      </ul>
      {menu.menu}
    </>
  );
}
