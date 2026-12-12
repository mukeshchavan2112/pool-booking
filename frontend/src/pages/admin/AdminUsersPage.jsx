import { useCallback, useEffect, useRef, useState } from 'react';
import { Users, UserX } from 'lucide-react';
import toast from 'react-hot-toast';
import { adminApi } from '../../api/adminApi';
import { Button } from '../../components/common/Button';
import { ConfirmationDialog } from '../../components/common/ConfirmationDialog';
import { DataTable } from '../../components/common/DataTable';
import { EmptyState } from '../../components/common/EmptyState';
import { ErrorState } from '../../components/common/ErrorState';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { PageHeader } from '../../components/common/PageHeader';
import { Pagination } from '../../components/common/Pagination';
import { StatusBadge } from '../../components/common/StatusBadge';
import { useAuth } from '../../hooks/useAuth';
import { DashboardLayout } from '../../layouts/DashboardLayout';
import { extractErrorMessage, isRequestCanceled } from '../../utils/errorUtils';
import { formatBookingDate } from '../../utils/formatters';
import { ADMIN_SIDEBAR_ITEMS } from './adminNav';

const PAGE_SIZE = 10;

export function AdminUsersPage() {
  const { user: currentUser } = useAuth();
  const [page, setPage] = useState(1);
  const [usersData, setUsersData] = useState({
    items: [],
    total: 0,
    page: 1,
    page_size: PAGE_SIZE,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [userToDeactivate, setUserToDeactivate] = useState(null);
  const [deactivating, setDeactivating] = useState(false);
  const abortRef = useRef(null);

  const loadUsers = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const data = await adminApi.listUsers(
        { page, page_size: PAGE_SIZE },
        { signal: controller.signal }
      );
      if (controller.signal.aborted) return;
      setUsersData(data);
    } catch (err) {
      if (isRequestCanceled(err) || controller.signal.aborted) return;
      setError(extractErrorMessage(err, 'Unable to load users.'));
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [page]);

  useEffect(() => {
    loadUsers();
    return () => abortRef.current?.abort();
  }, [loadUsers]);

  const handleConfirmDeactivate = async () => {
    if (!userToDeactivate) return;
    setDeactivating(true);
    try {
      await adminApi.deactivateUser(userToDeactivate.id);
      toast.success(`User "${userToDeactivate.email}" has been deactivated.`);
      setUserToDeactivate(null);
      await loadUsers();
    } catch (err) {
      toast.error(extractErrorMessage(err, 'Unable to deactivate user.'));
    } finally {
      setDeactivating(false);
    }
  };

  const columns = [
    {
      key: 'name',
      header: 'User',
      render: (row) => (
        <div>
          <p className="font-medium text-white">{row.name}</p>
          <p className="text-xs text-slate-400">{row.email}</p>
        </div>
      ),
    },
    {
      key: 'role',
      header: 'Role',
      render: (row) => <StatusBadge status={row.role} />,
    },
    {
      key: 'is_active',
      header: 'Status',
      render: (row) => (
        <StatusBadge status={row.is_active ? 'active' : 'inactive'} />
      ),
    },
    {
      key: 'created_at',
      header: 'Created',
      render: (row) => (
        <span className="text-xs text-slate-300">{formatBookingDate(row.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      header: 'Actions',
      render: (row) => {
        const isSelf = row.id === currentUser?.id;
        if (!row.is_active) {
          return <span className="text-xs text-slate-500">Deactivated</span>;
        }
        return (
          <Button
            size="sm"
            variant="danger"
            disabled={isSelf}
            title={isSelf ? 'You cannot deactivate your own account' : 'Deactivate user'}
            onClick={() => setUserToDeactivate(row)}
          >
            <UserX className="h-3.5 w-3.5" aria-hidden="true" />
            {isSelf ? 'Current Account' : 'Deactivate'}
          </Button>
        );
      },
    },
  ];

  return (
    <DashboardLayout sidebarTitle="Admin Console" sidebarItems={ADMIN_SIDEBAR_ITEMS}>
      <div className="space-y-6">
        <PageHeader
          title="Users"
          subtitle="View registered platform accounts. Deactivating a venue owner also deactivates their active venues."
        />

        {loading ? (
          <LoadingSpinner label="Loading users..." />
        ) : error ? (
          <ErrorState message={error} onRetry={loadUsers} />
        ) : (
          <>
            <DataTable
              columns={columns}
              rows={usersData.items}
              getRowKey={(row) => row.id}
              emptyState={
                <EmptyState
                  icon={Users}
                  title="No users found"
                  description="No accounts are registered yet."
                />
              }
            />
            <Pagination
              page={usersData.page}
              pageSize={usersData.page_size}
              total={usersData.total}
              onPageChange={setPage}
            />
          </>
        )}
      </div>

      <ConfirmationDialog
        isOpen={Boolean(userToDeactivate)}
        onClose={() => !deactivating && setUserToDeactivate(null)}
        onConfirm={handleConfirmDeactivate}
        loading={deactivating}
        title="Deactivate User Account"
        message={
          userToDeactivate
            ? `Deactivate ${userToDeactivate.name} (${userToDeactivate.email})? If this user owns active venues, all of their active venues will also be deactivated.`
            : ''
        }
        confirmLabel="Deactivate User"
      />
    </DashboardLayout>
  );
}
