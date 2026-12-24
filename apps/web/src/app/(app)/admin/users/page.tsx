'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  createUserRequestSchema,
  updateUserRequestSchema,
  type CreateUserRequest,
  type UpdateUserRequest,
  type UserDto,
} from '@maintainly/contracts';
import { Role } from '@maintainly/contracts/enums';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: Role.REQUESTER, label: 'Requester' },
  { value: Role.TECHNICIAN, label: 'Technician' },
  { value: Role.MANAGER, label: 'Manager' },
  { value: Role.ADMIN, label: 'Admin' },
];

async function fetchUsers(): Promise<UserDto[]> {
  const res = await fetch('/api/users');
  if (!res.ok) {
    throw new Error('Failed to load users.');
  }
  return (await res.json()) as UserDto[];
}

export default function AdminUsersPage() {
  const queryClient = useQueryClient();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [editing, setEditing] = useState<UserDto | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [deactivateTarget, setDeactivateTarget] = useState<UserDto | null>(null);

  const usersQuery = useQuery({
    queryKey: ['users'],
    queryFn: fetchUsers,
  });

  const createForm = useForm<CreateUserRequest>({
    resolver: zodResolver(createUserRequestSchema),
    defaultValues: { name: '', email: '', role: Role.REQUESTER, password: '' },
  });

  const editForm = useForm<UpdateUserRequest>({
    resolver: zodResolver(updateUserRequestSchema),
    defaultValues: { name: '', role: Role.REQUESTER, active: true },
  });

  const createMutation = useMutation({
    mutationFn: async (values: CreateUserRequest) => {
      const res = await fetch('/api/users', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (res.status === 409) {
        throw new Error('A user with this email already exists.');
      }
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not create user.');
      }
      return (await res.json()) as UserDto;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      setSheetOpen(false);
      createForm.reset();
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, values }: { id: string; values: UpdateUserRequest }) => {
      const res = await fetch(`/api/users/${id}`, {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(values),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { message?: string };
        throw new Error(body.message ?? 'Could not update user.');
      }
      return (await res.json()) as UserDto;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['users'] });
      setSheetOpen(false);
      setEditing(null);
      setDeactivateTarget(null);
    },
    onError: (err: Error) => {
      setFormError(err.message);
    },
  });

  function openCreate() {
    setFormError(null);
    setEditing(null);
    createForm.reset({ name: '', email: '', role: Role.REQUESTER, password: '' });
    setSheetOpen(true);
  }

  function openEdit(user: UserDto) {
    setFormError(null);
    setEditing(user);
    editForm.reset({ name: user.name, role: user.role, active: user.active });
    setSheetOpen(true);
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-text-primary">Users & Roles</h1>
          <p className="text-sm text-text-secondary">
            Manage team access and deactivate accounts.
          </p>
        </div>
        <Button
          type="button"
          onClick={openCreate}
          className="h-11 bg-primary text-primary-foreground hover:bg-primary-hover"
        >
          <Plus className="h-4 w-4 mr-1.5" />
          New user
        </Button>
      </div>

      <div className="rounded-lg border border-border-default bg-surface-card overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {usersQuery.isLoading && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-sm text-text-muted">
                  Loading users…
                </TableCell>
              </TableRow>
            )}
            {usersQuery.isError && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-sm text-destructive">
                  Could not load users. Please refresh.
                </TableCell>
              </TableRow>
            )}
            {usersQuery.data && usersQuery.data.length === 0 && (
              <TableRow>
                <TableCell colSpan={4} className="py-8 text-center text-sm text-text-muted">
                  No users found.
                </TableCell>
              </TableRow>
            )}
            {usersQuery.data?.map((user) => (
              <TableRow
                key={user.id}
                onClick={() => openEdit(user)}
                className="cursor-pointer hover:bg-canvas"
              >
                <TableCell className="font-medium text-text-primary">{user.name}</TableCell>
                <TableCell className="text-text-secondary">{user.email}</TableCell>
                <TableCell>
                  <Badge variant="outline">{user.role}</Badge>
                </TableCell>
                <TableCell>
                  <Badge
                    className={
                      user.active
                        ? 'bg-sla-track-bg text-sla-track-text border-sla-track-border'
                        : 'bg-hold-bg text-hold-text border-hold-border'
                    }
                  >
                    {user.active ? 'Active' : 'Inactive'}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="right" className="w-full sm:max-w-[420px]">
          <SheetHeader>
            <SheetTitle>{editing ? 'Edit user' : 'New user'}</SheetTitle>
            <SheetDescription>
              {editing
                ? 'Update name, role, or account status.'
                : 'Create a user with a temporary password.'}
            </SheetDescription>
          </SheetHeader>

          <div className="px-4 space-y-4">
            {formError && (
              <Alert variant="destructive">
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}

            {!editing ? (
              <form
                id="create-user-form"
                onSubmit={createForm.handleSubmit((values) => {
                  setFormError(null);
                  createMutation.mutate(values);
                })}
                className="space-y-4"
                noValidate
              >
                <div className="space-y-1.5">
                  <Label htmlFor="create-name">Full name</Label>
                  <Input id="create-name" className="h-11" {...createForm.register('name')} />
                  {createForm.formState.errors.name && (
                    <p className="text-xs text-destructive">
                      {createForm.formState.errors.name.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="create-email">Work email</Label>
                  <Input
                    id="create-email"
                    type="email"
                    className="h-11"
                    {...createForm.register('email')}
                  />
                  {createForm.formState.errors.email && (
                    <p className="text-xs text-destructive">
                      {createForm.formState.errors.email.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label>Role</Label>
                  <Select
                    value={createForm.watch('role')}
                    onValueChange={(value) => {
                      if (value) {
                        createForm.setValue('role', value as Role, { shouldValidate: true });
                      }
                    }}
                  >
                    <SelectTrigger className="w-full h-11">
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="create-password">Temporary password</Label>
                  <Input
                    id="create-password"
                    type="password"
                    className="h-11"
                    {...createForm.register('password')}
                  />
                  {createForm.formState.errors.password && (
                    <p className="text-xs text-destructive">
                      {createForm.formState.errors.password.message}
                    </p>
                  )}
                </div>
              </form>
            ) : (
              <form
                id="edit-user-form"
                onSubmit={editForm.handleSubmit((values) => {
                  setFormError(null);
                  updateMutation.mutate({
                    id: editing.id,
                    values: { name: values.name, role: values.role },
                  });
                })}
                className="space-y-4"
                noValidate
              >
                <div className="space-y-1">
                  <Label>Work email</Label>
                  <p className="text-sm text-text-secondary">{editing.email}</p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="edit-name">Full name</Label>
                  <Input id="edit-name" className="h-11" {...editForm.register('name')} />
                  {editForm.formState.errors.name && (
                    <p className="text-xs text-destructive">
                      {editForm.formState.errors.name.message}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <Label>Role</Label>
                  <Select
                    value={editForm.watch('role')}
                    onValueChange={(value) => {
                      if (value) {
                        editForm.setValue('role', value as Role, { shouldValidate: true });
                      }
                    }}
                  >
                    <SelectTrigger className="w-full h-11">
                      <SelectValue placeholder="Select a role" />
                    </SelectTrigger>
                    <SelectContent>
                      {ROLE_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value}>
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="pt-2 border-t border-border-subtle">
                  {editing.active ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setDeactivateTarget(editing)}
                      className="w-full h-11 text-destructive border-sla-breach-border hover:bg-sla-breach-bg"
                    >
                      Deactivate account
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={updateMutation.isPending}
                      onClick={() => {
                        setFormError(null);
                        updateMutation.mutate({
                          id: editing.id,
                          values: { active: true },
                        });
                      }}
                      className="w-full h-11"
                    >
                      Reactivate account
                    </Button>
                  )}
                </div>
              </form>
            )}
          </div>

          <SheetFooter className="flex-row justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setSheetOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              form={editing ? 'edit-user-form' : 'create-user-form'}
              disabled={createMutation.isPending || updateMutation.isPending}
              className="bg-primary text-primary-foreground hover:bg-primary-hover"
            >
              Save
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={deactivateTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeactivateTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deactivate {deactivateTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This blocks sign-in and revokes all active refresh tokens immediately.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (!deactivateTarget) return;
                setFormError(null);
                updateMutation.mutate({
                  id: deactivateTarget.id,
                  values: { active: false },
                });
              }}
              className="bg-destructive text-white hover:bg-destructive/90"
            >
              Deactivate
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
