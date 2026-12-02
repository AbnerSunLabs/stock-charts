'use client';

import { useCallback, useState } from 'react';
import type { GridStrategyMetadata } from '@/types/grid-strategy-storage';

export interface UseGridNameModalReturn {
  open: boolean;
  mode: 'create' | 'rename';
  renameTarget: GridStrategyMetadata | null;
  error: string | null;
  setError: (error: string | null) => void;
  openCreate: () => void;
  openRename: (strategy: GridStrategyMetadata) => void;
  close: () => void;
}

/**
 * 管理策略命名/重命名浮层的 4 项关联状态，避免页面手写多处四连重置。
 */
export function useGridNameModal(): UseGridNameModalReturn {
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'create' | 'rename'>('create');
  const [renameTarget, setRenameTarget] = useState<GridStrategyMetadata | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  const openCreate = useCallback(() => {
    setMode('create');
    setRenameTarget(null);
    setError(null);
    setOpen(true);
  }, []);

  const openRename = useCallback((strategy: GridStrategyMetadata) => {
    setMode('rename');
    setRenameTarget(strategy);
    setError(null);
    setOpen(true);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
  }, []);

  return {
    open,
    mode,
    renameTarget,
    error,
    setError,
    openCreate,
    openRename,
    close,
  };
}
