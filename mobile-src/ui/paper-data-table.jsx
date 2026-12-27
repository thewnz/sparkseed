import { useMemo, useState } from 'react';
import {
  columnResizingFeature,
  columnSizingFeature,
  columnVisibilityFeature,
  createSortedRowModel,
  flexRender,
  rowSelectionFeature,
  rowSortingFeature,
  sortFns,
  tableFeatures,
  useTable,
} from '@tanstack/react-table';
import { FloatingPopover } from './floating.jsx';
import { Icon } from '../icons.jsx';
import { PaperRating } from '../paper-rating.jsx';
import { safeGet, safeSet } from '../safe-storage.mjs';

const DENSITY_STORAGE_KEY = 'sparkseed:paper-table-density';
const VALID_DENSITIES = ['compact', 'short', 'medium'];
const DENSITY_LABELS = {
  compact: '紧凑',
  short: '标准',
  medium: '宽松',
};

const statusLabels = {
  queued: '待解析',
  running: '提取中',
  ready: '已解析',
  empty: '无文字层',
  failed: '解析失败',
  linked: '仅题录',
};

const readLabels = {
  unread: '未读',
  reading: '在读',
  done: '已读',
};

const nextReadState = {
  unread: 'reading',
  reading: 'done',
  done: 'unread',
};

const COLUMN_LABELS = {
  author: '作者',
  year: '年份',
  venue: '期刊 / 会议',
  read_status: '进度',
  rating: '评分',
  status: '状态',
};

const paperTableFeatures = tableFeatures({
  rowSortingFeature,
  rowSelectionFeature,
  columnVisibilityFeature,
  columnSizingFeature,
  columnResizingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

function CategoryChips({ paper, categories }) {
  const matched = (paper.categoryIds || [])
    .map(id => categories.find(cat => cat.id === id))
    .filter(Boolean);
  if (!matched.length) return null;
  return (
    <span className="row-tags">
      {matched.map(category => (
        <span className="category-chip" key={category.id}>
          <span
            className="color-dot"
            style={{ background: category.color || 'var(--edge)' }}
          />
          {category.name}
        </span>
      ))}
    </span>
  );
}

export function PaperDataTable({
  rows = [],
  categories = [],
  active = '',
  compareIds = [],
  onSelect,
  onOpen,
  onRate,
  onFavorite,
  onReadStatus,
  onToggleCompare,
  onBulkExportBibtex,
  onBulkMarkRead,
  onBulkCompare,
}) {
  const [sorting, setSorting] = useState([]);
  const [rowSelection, setRowSelection] = useState({});
  const [columnVisibility, setColumnVisibility] = useState({});
  const [columnSizing, setColumnSizing] = useState({});
  const [density, setDensity] = useState(() => {
    const saved = safeGet(DENSITY_STORAGE_KEY, 'short');
    return VALID_DENSITIES.includes(saved) ? saved : 'short';
  });

  function changeDensity(next) {
    setDensity(next);
    safeSet(DENSITY_STORAGE_KEY, next);
  }

  const compareSet = useMemo(() => new Set(compareIds), [compareIds]);

  const columns = useMemo(
    () => [
      {
        id: 'select',
        size: 36,
        minSize: 36,
        maxSize: 44,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        header: ({ table }) => (
          <input
            type="checkbox"
            aria-label="全选当前文献"
            checked={table.getIsAllRowsSelected()}
            ref={el => {
              if (el) {
                el.indeterminate =
                  !table.getIsAllRowsSelected() && table.getIsSomeRowsSelected();
              }
            }}
            onChange={table.getToggleAllRowsSelectedHandler()}
            onClick={e => e.stopPropagation()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            aria-label={`选择 ${row.original.title || '文献'}`}
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            onClick={e => e.stopPropagation()}
          />
        ),
      },
      {
        id: 'favorite',
        accessorFn: row => (row.favorite ? 1 : 0),
        size: 40,
        minSize: 36,
        maxSize: 48,
        enableHiding: false,
        enableResizing: false,
        header: () => <span className="visually-hidden">收藏</span>,
        cell: ({ row }) => {
          const paper = row.original;
          return (
            <button
              type="button"
              className="row-favorite"
              aria-label={paper.favorite ? '取消星标' : '加星标'}
              aria-pressed={Boolean(paper.favorite)}
              onClick={event => {
                event.stopPropagation();
                onFavorite?.(paper.id, !paper.favorite);
              }}
            >
              <Icon name="star" />
            </button>
          );
        },
      },
      {
        id: 'title',
        accessorKey: 'title',
        size: 320,
        minSize: 160,
        enableHiding: false,
        header: '论文题名',
        cell: ({ row }) => {
          const paper = row.original;
          return (
            <div className="ss-table-title-cell">
              <span className="table-title">{paper.title}</span>
              <CategoryChips paper={paper} categories={categories} />
            </div>
          );
        },
      },
      {
        id: 'author',
        accessorKey: 'author',
        size: 148,
        minSize: 90,
        header: '作者',
        cell: ({ getValue }) => (
          <span className="ss-table-ellipsis">{getValue() || '—'}</span>
        ),
      },
      {
        id: 'year',
        accessorKey: 'year',
        size: 76,
        minSize: 60,
        header: '年份',
        cell: ({ getValue }) => (
          <span className="table-year">{getValue() || '—'}</span>
        ),
      },
      {
        id: 'venue',
        accessorKey: 'venue',
        size: 140,
        minSize: 80,
        header: '期刊 / 会议',
        cell: ({ getValue }) => (
          <span className="table-venue ss-table-ellipsis">{getValue() || '—'}</span>
        ),
      },
      {
        id: 'read_status',
        accessorKey: 'read_status',
        size: 86,
        minSize: 72,
        header: '进度',
        cell: ({ row }) => {
          const paper = row.original;
          const readKey = paper.read_status || 'unread';
          return (
            <button
              type="button"
              className="read-cycle-pill"
              data-read={readKey}
              onClick={event => {
                event.stopPropagation();
                onReadStatus?.(paper.id, nextReadState[readKey] || 'reading');
              }}
            >
              {readLabels[readKey] || '未读'}
            </button>
          );
        },
      },
      {
        id: 'rating',
        accessorKey: 'rating',
        size: 112,
        minSize: 96,
        header: '评分',
        cell: ({ row }) => {
          const paper = row.original;
          return (
            <PaperRating
              compact
              value={paper.rating || 0}
              onChange={value => onRate?.(paper.id, value)}
            />
          );
        },
      },
      {
        id: 'status',
        accessorKey: 'status',
        size: 86,
        minSize: 72,
        header: '状态',
        cell: ({ row }) => {
          const paper = row.original;
          return (
            <span className="row-status" data-status={paper.status}>
              {statusLabels[paper.status] || '已收录'}
            </span>
          );
        },
      },
      {
        id: 'actions',
        size: 108,
        minSize: 92,
        enableSorting: false,
        enableHiding: false,
        enableResizing: false,
        header: '操作',
        cell: ({ row }) => {
          const paper = row.original;
          const inCompare = compareSet.has(paper.id);
          return (
            <div className="ss-table-row-actions">
              {onToggleCompare && (
                <button
                  type="button"
                  className="quiet row-compare-cta"
                  aria-pressed={inCompare}
                  title={inCompare ? '移出跨篇对比' : '加入跨篇对比'}
                  onClick={event => {
                    event.stopPropagation();
                    onToggleCompare(paper.id);
                  }}
                >
                  {inCompare ? '已入' : '对比'}
                </button>
              )}
              <button
                type="button"
                className="row-open"
                title="打开研读"
                aria-label="打开研读"
                onClick={event => {
                  event.stopPropagation();
                  onOpen?.(paper.id);
                }}
              >
                <Icon name="book" />
              </button>
            </div>
          );
        },
      },
    ],
    [categories, compareSet, onFavorite, onOpen, onRate, onReadStatus, onToggleCompare],
  );

  const table = useTable(
    {
      features: paperTableFeatures,
      data: rows,
      columns,
      getRowId: row => row.id,
      enableMultiSort: true,
      enableRowSelection: true,
      enableColumnResizing: true,
      columnResizeMode: 'onChange',
      state: {
        sorting,
        rowSelection,
        columnVisibility,
        columnSizing,
      },
      onSortingChange: setSorting,
      onRowSelectionChange: setRowSelection,
      onColumnVisibilityChange: setColumnVisibility,
      onColumnSizingChange: setColumnSizing,
    },
    state => state,
  );

  const selectedIds = table.getSelectedRowModel().rows.map(row => row.original.id);
  const hideableColumns = table.getAllLeafColumns().filter(col => col.getCanHide());
  const canCompareBulk = selectedIds.length >= 2 && selectedIds.length <= 4;

  return (
    <div className="ss-data-table-shell" data-density={density}>
      <div className="ss-table-toolbar">
        <div className="ss-table-toolbar-meta muted">
          <Icon name="table" className="ss-toolbar-icon" />
          <span>共 {rows.length} 篇</span>
          <span className="ss-table-sort-hint">按住 Shift 可多列排序</span>
        </div>

        <div className="ss-table-toolbar-actions">
          <div className="ss-density-switch" role="group" aria-label="表格密度">
            {VALID_DENSITIES.map(mode => (
              <button
                key={mode}
                type="button"
                className="quiet"
                aria-pressed={density === mode}
                data-active={density === mode || undefined}
                onClick={() => changeDensity(mode)}
              >
                {DENSITY_LABELS[mode]}
              </button>
            ))}
          </div>

          <FloatingPopover
            placement="bottom-end"
            className="ss-columns-popover"
            trigger={
              <button type="button" className="quiet icon-label" title="显示或隐藏表格列">
                <Icon name="columns" />
                <span>列显示</span>
              </button>
            }
          >
            <div className="ss-columns-menu">
              <div className="ss-columns-menu-head">显示列</div>
              {hideableColumns.map(col => (
                <label key={col.id} className="ss-columns-option">
                  <input
                    type="checkbox"
                    checked={col.getIsVisible()}
                    onChange={col.getToggleVisibilityHandler()}
                  />
                  <span>{COLUMN_LABELS[col.id] || col.id}</span>
                </label>
              ))}
            </div>
          </FloatingPopover>
        </div>
      </div>

      {selectedIds.length > 0 && (
        <div className="ss-bulk-bar" role="region" aria-label="批量操作">
          <strong>已选 {selectedIds.length} 篇</strong>
          <div className="ss-bulk-actions">
            {onBulkExportBibtex && (
              <button
                type="button"
                className="quiet icon-label"
                onClick={() => onBulkExportBibtex(selectedIds)}
              >
                <Icon name="bibtex" />
                <span>导出 BibTeX</span>
              </button>
            )}
            {onBulkMarkRead && (
              <button
                type="button"
                className="quiet icon-label"
                onClick={() => {
                  onBulkMarkRead(selectedIds, 'done');
                  table.resetRowSelection();
                }}
              >
                <Icon name="check" />
                <span>标记已读</span>
              </button>
            )}
            {onBulkCompare && (
              <button
                type="button"
                className="quiet icon-label"
                disabled={!canCompareBulk}
                title={canCompareBulk ? '跨篇对比选中论文' : '请选择 2–4 篇文献进行跨篇对比'}
                onClick={() => onBulkCompare(selectedIds.slice(0, 4))}
              >
                <Icon name="split" />
                <span>跨篇对比</span>
              </button>
            )}
            <button
              type="button"
              className="quiet"
              onClick={() => table.resetRowSelection()}
            >
              取消选择
            </button>
          </div>
        </div>
      )}

      <div className="paper-table-wrap">
        <table
          className="paper-table ss-data-table"
          style={{ width: Math.max(table.getTotalSize(), 680) }}
        >
          <thead>
            {table.getHeaderGroups().map(headerGroup => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map(header => {
                  const canSort = header.column.getCanSort();
                  const sortedDir = header.column.getIsSorted();
                  const sortIndex = header.column.getSortIndex();
                  return (
                    <th
                      key={header.id}
                      style={{ width: header.getSize(), position: 'relative' }}
                      aria-sort={
                        sortedDir === 'asc'
                          ? 'ascending'
                          : sortedDir === 'desc'
                            ? 'descending'
                            : undefined
                      }
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          className="quiet ss-th-sort-btn"
                          onClick={header.column.getToggleSortingHandler()}
                        >
                          {flexRender(
                            header.column.columnDef.header,
                            header.getContext(),
                          )}
                          {sortedDir && (
                            <span className="ss-sort-indicator">
                              <Icon
                                name={sortedDir === 'asc' ? 'sortAsc' : 'sortDesc'}
                                className="ss-sort-icon"
                              />
                              {sorting.length > 1 && sortIndex >= 0 ? sortIndex + 1 : ''}
                            </span>
                          )}
                        </button>
                      ) : (
                        flexRender(
                          header.column.columnDef.header,
                          header.getContext(),
                        )
                      )}

                      {header.column.getCanResize() && (
                        <div
                          className="ss-col-resizer"
                          data-resizing={header.column.getIsResizing() || undefined}
                          onMouseDown={header.getResizeHandler()}
                          onTouchStart={header.getResizeHandler()}
                          onClick={e => e.stopPropagation()}
                          role="separator"
                          aria-orientation="vertical"
                          aria-label="调整列宽"
                        />
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {table.getRowModel().rows.map(row => {
              const paper = row.original;
              return (
                <tr
                  key={row.id}
                  data-active={paper.id === active || undefined}
                  data-selected={row.getIsSelected() || undefined}
                  onClick={() => onSelect?.(paper.id)}
                  onDoubleClick={() => onOpen?.(paper.id)}
                >
                  {row.getVisibleCells().map(cell => (
                    <td
                      key={cell.id}
                      style={{ width: cell.column.getSize() }}
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
