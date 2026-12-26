import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { AppShell } from './components/AppShell';
import { useDmexData } from './hooks/useDmexData';
import { ASSET_CODES, type AssetCode } from './types/dmex';
import { InvestorDashboardPage } from './pages/investor/InvestorDashboardPage';
import { InvestorDepositPage } from './pages/investor/InvestorDepositPage';
import { AdminOverviewPage } from './pages/admin/AdminOverviewPage';
import { AdminInvestorsPage } from './pages/admin/AdminInvestorsPage';
import { AdminInvestorDetailPage } from './pages/admin/AdminInvestorDetailPage';
import { AdminAssetsPage } from './pages/admin/AdminAssetsPage';
import { AdminOperationsPage } from './pages/admin/AdminOperationsPage';
import { AdminDepositsPage } from './pages/admin/AdminDepositsPage';
import { AdminWithdrawalsPage } from './pages/admin/AdminWithdrawalsPage';
import { AdminFundAssetsPage } from './pages/admin/AdminFundAssetsPage';
import { AdminAuditLogsPage } from './pages/admin/AdminAuditLogsPage';

function getBreadcrumb(path: string): string {
  if (path === '/admin') return 'Administration / Overview';
  if (path === '/admin/investors') return 'Administration / Investors';
  if (path.startsWith('/admin/investors/') && path.endsWith('/preview')) {
    return 'Administration / Investors / Investor View Preview';
  }
  if (path.startsWith('/admin/investors/')) return 'Administration / Investors / Account Detail';
  if (path === '/admin/operations') return 'Administration / Investment Operations';
  if (path === '/admin/deposits') return 'Administration / Deposit Requests';
  if (path === '/admin/withdrawals') return 'Administration / Withdrawal Requests';
  if (path === '/admin/fund-assets') return 'Administration / Fund Custody & Reconciliation';
  if (path === '/admin/assets') return 'Administration / Asset Registry';
  if (path === '/admin/audit-logs') return 'Administration / Audit Logs';
  if (path === '/investor/deposit') return 'Investor Portal / Deposit Request';
  return 'Investor Portal / Portfolio';
}

function DmexRouter() {
  const { user, profile, authReady, logOut } = useAuth();
  const data = useDmexData(profile, authReady);

  const [currentPath, setCurrentPath] = useState<string>(() => {
    const p = window.location.pathname;
    return p && p !== '/' ? p : '/';
  });

  const navigate = useCallback((nextPath: string) => {
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    setCurrentPath(nextPath);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setCurrentPath(window.location.pathname || '/');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Role-based default redirect
  useEffect(() => {
    if (!authReady || !profile) return;
    const isAdmin = profile.role === 'admin' && profile.status === 'active';
    if (currentPath === '/' || currentPath === '/auth/confirm') {
      navigate(isAdmin ? '/admin' : '/investor');
    } else if (!isAdmin && currentPath.startsWith('/admin')) {
      navigate('/investor');
    } else if (isAdmin && currentPath.startsWith('/investor')) {
      navigate('/admin');
    }
  }, [authReady, profile, currentPath, navigate]);

  const activeAssets = useMemo<AssetCode[]>(() => {
    if (data.assets.length === 0) return ASSET_CODES;
    const active = data.assets.filter((a) => a.isActive).map((a) => a.code);
    return active.length > 0 ? active : ASSET_CODES;
  }, [data.assets]);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center">
        <div className="text-sm text-[#64748B]">Loading DMEX Invest Portfolio...</div>
      </div>
    );
  }

  if (!user || !profile) {
    return <LoginScreen />;
  }

  if (profile.status !== 'active') {
    return (
      <div className="min-h-screen bg-[#F8F9FB] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E2E8F0] rounded-lg p-8 text-center">
          <h1 className="text-lg font-semibold text-[#0F172A]">Account inactive</h1>
          <p className="mt-2 text-sm text-[#64748B]">
            Your account ({profile.email}) is currently inactive. Contact the fund administrator to
            restore access.
          </p>
          <button
            type="button"
            onClick={logOut}
            className="mt-6 px-4 py-2 text-sm font-medium text-white bg-[#0F172A] rounded-md hover:bg-[#1E293B]"
          >
            Sign out
          </button>
        </div>
      </div>
    );
  }

  const pendingDepositsCount = data.deposits.filter((d) => d.status === 'pending').length;
  const pendingWithdrawalsCount = data.withdrawals.filter(
    (w) => w.status === 'pending' || w.status === 'approved'
  ).length;

  const renderContent = () => {
    if (data.loading) {
      return (
        <div className="space-y-4">
          <div className="h-16 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-28 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
            ))}
          </div>
          <div className="h-64 bg-white border border-[#E2E8F0] rounded-lg animate-pulse" />
        </div>
      );
    }

    if (profile.role === 'admin') {
      if (currentPath.startsWith('/admin/investors/')) {
        const parts = currentPath.replace('/admin/investors/', '').split('/');
        const invId = parts[0];
        const isPreview = parts[1] === 'preview';
        const inv = data.profiles.find((p) => p.uid === invId);
        if (isPreview && inv) {
          return (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 bg-[#FBF7EE] border border-[#E7D5AE] rounded-md text-sm text-[#78591C]">
                <span>
                  Previewing investor portal as <strong>{inv.fullName}</strong> ({inv.email}) —
                  read-only administrator preview.
                </span>
                <button
                  type="button"
                  onClick={() => navigate(`/admin/investors/${inv.uid}`)}
                  className="font-medium text-[#0F172A] underline hover:text-[#A17C2E] whitespace-nowrap shrink-0"
                >
                  Back to account detail
                </button>
              </div>
              <InvestorDashboardPage
                profile={inv}
                ledger={data.investorLedger}
                withdrawals={data.withdrawals}
                snapshots={data.snapshots}
                allocations={data.allocations}
                activeAssets={activeAssets}
                isAdminPreview
                onNavigate={navigate}
              />
            </div>
          );
        }
        return (
          <AdminInvestorDetailPage
            actor={profile}
            investor={inv}
            investorLedger={data.investorLedger}
            withdrawals={data.withdrawals}
            snapshots={data.snapshots}
            allocations={data.allocations}
            activeAssets={activeAssets}
            onNavigate={navigate}
          />
        );
      }
      if (currentPath === '/admin/investors') {
        return (
          <AdminInvestorsPage
            actor={profile}
            profiles={data.profiles}
            invitations={data.invitations}
            investorLedger={data.investorLedger}
            withdrawals={data.withdrawals}
            onNavigate={navigate}
          />
        );
      }
      if (currentPath === '/admin/operations') {
        return (
          <AdminOperationsPage
            actor={profile}
            operations={data.operations}
            expenses={data.expenses}
            partialClosings={data.partialClosings}
            snapshots={data.snapshots}
            allocations={data.allocations}
            profiles={data.profiles}
            investorLedger={data.investorLedger}
            activeAssets={activeAssets}
          />
        );
      }
      if (currentPath === '/admin/deposits') {
        return <AdminDepositsPage actor={profile} deposits={data.deposits} />;
      }
      if (currentPath === '/admin/withdrawals') {
        return <AdminWithdrawalsPage actor={profile} withdrawals={data.withdrawals} />;
      }
      if (currentPath === '/admin/fund-assets') {
        return (
          <AdminFundAssetsPage
            actor={profile}
            investorLedger={data.investorLedger}
            fundLedger={data.fundLedger}
            activeAssets={activeAssets}
          />
        );
      }
      if (currentPath === '/admin/assets') {
        return <AdminAssetsPage actor={profile} assets={data.assets} />;
      }
      if (currentPath === '/admin/audit-logs') {
        return <AdminAuditLogsPage auditLogs={data.auditLogs} />;
      }
      return (
        <AdminOverviewPage
          actor={profile}
          profiles={data.profiles}
          investorLedger={data.investorLedger}
          fundLedger={data.fundLedger}
          deposits={data.deposits}
          withdrawals={data.withdrawals}
          operations={data.operations}
          auditLogs={data.auditLogs}
          isSeeded={data.isSeeded}
          onNavigate={navigate}
        />
      );
    }

    // Investor portal routes
    if (currentPath === '/investor/deposit') {
      return (
        <InvestorDepositPage
          profile={profile}
          deposits={data.deposits}
          activeAssets={activeAssets}
          onNavigate={navigate}
        />
      );
    }
    return (
      <InvestorDashboardPage
        profile={profile}
        ledger={data.investorLedger}
        withdrawals={data.withdrawals}
        snapshots={data.snapshots}
        allocations={data.allocations}
        activeAssets={activeAssets}
        onNavigate={navigate}
      />
    );
  };

  return (
    <AppShell
      profile={profile}
      currentPath={currentPath}
      onNavigate={navigate}
      onSignOut={logOut}
      pendingDeposits={pendingDepositsCount}
      pendingWithdrawals={pendingWithdrawalsCount}
      breadcrumb={getBreadcrumb(currentPath)}
    >
      {renderContent()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <DmexRouter />
      </AuthProvider>
    </ErrorBoundary>
  );
}
