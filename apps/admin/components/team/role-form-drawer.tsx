'use client';

import { canGiveRole } from '@/lib/admin-permissions';
import type { AdminPermissionInfo } from '@/lib/dashboard';
import { groupPermissions } from '@/lib/role-permissions';
import {
  Button,
  Checkbox,
  Input,
  Label,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@tamiym/ui';

export type RoleDraft = {
  id: string | null;
  name: string;
  description: string;
  permissions: string[];
};

interface RoleFormDrawerProps {
  draft: RoleDraft | null;
  onChange: (draft: RoleDraft) => void;
  onClose: () => void;
  onSubmit: () => void;
  catalogue: AdminPermissionInfo[];
  catalogueError: boolean;
  onRetryCatalogue: () => void;
  held: ReadonlySet<string>;
  error: string | null;
  saving: boolean;
  /** Gets the focus back on close: the drawer has no trigger of its own. */
  returnFocusTo: () => HTMLElement | null;
}

export function RoleFormDrawer({
  draft,
  onChange,
  onClose,
  onSubmit,
  catalogue,
  catalogueError,
  onRetryCatalogue,
  held,
  error,
  saving,
  returnFocusTo,
}: RoleFormDrawerProps) {
  const selected = new Set(draft?.permissions);
  // A permission the role already has can be removed even by someone who does not hold it.
  const holdable = (code: string) => canGiveRole(held, [code]) || selected.has(code);

  function setPermissions(codes: string[], checked: boolean) {
    if (!draft) return;
    const next = new Set(draft.permissions);
    for (const code of codes) {
      if (checked) next.add(code);
      else next.delete(code);
    }
    onChange({ ...draft, permissions: [...next] });
  }

  // Stays open while saving: a refusal is shown in the form, so the form must still be there.
  return (
    <Sheet open={draft !== null} onOpenChange={(open) => (open || saving ? undefined : onClose())}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-xl"
        // A stray click beside the drawer must not throw away what was typed and ticked.
        onInteractOutside={(event) => event.preventDefault()}
        onCloseAutoFocus={(event) => {
          const target = returnFocusTo();
          if (!target?.isConnected) return;
          event.preventDefault();
          target.focus();
        }}
      >
        <SheetHeader className="border-b border-black/8 pr-12">
          <SheetTitle>{draft?.id ? 'Edit role' : 'New role'}</SheetTitle>
          <SheetDescription>
            Name the role, then tick what its admins may do. You can only give permissions you hold
            yourself.
          </SheetDescription>
        </SheetHeader>
        {draft ? (
          <form
            className="flex min-h-0 flex-1 flex-col"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              onSubmit();
            }}
          >
            <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
              <div className="space-y-2">
                <Label htmlFor="role-name">Name</Label>
                <Input
                  id="role-name"
                  value={draft.name}
                  onChange={(e) => onChange({ ...draft, name: e.target.value })}
                  maxLength={60}
                  placeholder="e.g. Customer support"
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="role-description">Description (optional)</Label>
                <Input
                  id="role-description"
                  value={draft.description}
                  onChange={(e) => onChange({ ...draft, description: e.target.value })}
                  maxLength={300}
                  placeholder="Who is this role for?"
                  className="rounded-xl"
                />
              </div>

              {catalogueError ? (
                <div className="space-y-2">
                  <p className="text-sm text-red-700">Could not load the permission list.</p>
                  <Button type="button" size="sm" variant="outline" onClick={onRetryCatalogue}>
                    Retry
                  </Button>
                </div>
              ) : null}

              {groupPermissions(catalogue).map((group) => {
                const codes = group.permissions.map((p) => p.code);
                const allowed = codes.filter(holdable);
                const count = codes.filter((code) => selected.has(code)).length;
                const all = allowed.length > 0 && allowed.every((code) => selected.has(code));
                return (
                  <fieldset key={group.area} className="rounded-xl border border-black/8 p-3">
                    <legend className="px-1 text-sm font-semibold text-tamiym-blue">
                      {group.label}
                      <span className="ml-2 text-xs font-normal text-black/55">
                        {count} of {codes.length}
                      </span>
                    </legend>
                    <div className="space-y-3">
                      {codes.length > 1 && allowed.length > 0 ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-auto p-0 text-xs underline"
                          aria-label={`${all ? 'Clear' : 'Select'} all ${group.label} permissions`}
                          onClick={() => setPermissions(allowed, !all)}
                        >
                          {all ? 'Clear all' : 'Select all'}
                        </Button>
                      ) : null}
                      {group.permissions.map((p) => {
                        const id = `perm-${p.code}`;
                        return (
                          <div key={p.code} className="flex items-start gap-3">
                            <Checkbox
                              id={id}
                              checked={selected.has(p.code)}
                              disabled={!holdable(p.code)}
                              onCheckedChange={(checked) =>
                                setPermissions([p.code], checked === true)
                              }
                            />
                            <Label htmlFor={id} className="block font-normal">
                              <span className="block">{p.description}</span>
                              <span className="block text-xs text-black/45">
                                {p.code}
                                {holdable(p.code) ? '' : ' (you do not hold this permission)'}
                              </span>
                            </Label>
                          </div>
                        );
                      })}
                    </div>
                  </fieldset>
                );
              })}
            </div>
            <SheetFooter className="border-t border-black/8">
              {error ? (
                <p role="alert" className="text-sm text-red-700">
                  {error}
                </p>
              ) : null}
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm text-black/65" aria-live="polite">
                  {selected.size} {selected.size === 1 ? 'permission' : 'permissions'} selected
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-xl"
                    disabled={saving}
                    onClick={onClose}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" className="rounded-xl" disabled={saving}>
                    {saving ? 'Saving…' : 'Save role'}
                  </Button>
                </div>
              </div>
            </SheetFooter>
          </form>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
