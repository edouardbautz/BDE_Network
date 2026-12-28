'use client';

import { useState, type ComponentProps } from 'react';
import { CircleCheck } from 'lucide-react';
import { RoleForm } from '@/components/roles/role-form';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { practised } from '@/lib/tutorial/signal';

/** The real form of a role, whose button creates nothing. */
export function PracticeRole({
  done,
  ...form
}: Omit<ComponentProps<typeof RoleForm>, 'action'> & { done: string }) {
  const [created, setCreated] = useState(false);
  if (created)
    return (
      <Alert variant="success">
        <CircleCheck />
        <AlertDescription>{done}</AlertDescription>
      </Alert>
    );
  return (
    <RoleForm
      {...form}
      action={async () => {
        setCreated(true);
        practised('role');
        return {};
      }}
    />
  );
}
