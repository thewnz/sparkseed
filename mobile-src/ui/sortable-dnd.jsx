import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Icon } from '../icons.jsx';

export function PaperDndContext({
  papers = [],
  onDropPaperToCategory,
  children,
}) {
  const [activePaper, setActivePaper] = useState(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 },
    }),
    useSensor(KeyboardSensor),
  );

  function handleDragStart(event) {
    const data = event.active?.data?.current;
    const rawId = String(event.active?.id || '');
    const paperId =
      data?.paperId || (rawId.startsWith('paper:') ? rawId.slice(6) : '');
    const found = papers.find(p => p.id === paperId);
    setActivePaper({
      id: paperId,
      title: data?.paperTitle || found?.title || '文献',
    });
  }

  function handleDragEnd(event) {
    const { active, over } = event;
    setActivePaper(null);
    if (!active || !over) return;

    const activeRaw = String(active.id || '');
    const overRaw = String(over.id || '');
    const paperId =
      active.data?.current?.paperId ||
      (activeRaw.startsWith('paper:') ? activeRaw.slice(6) : '');
    const categoryId =
      over.data?.current?.categoryId ||
      (overRaw.startsWith('cat:') ? overRaw.slice(4) : '');

    if (paperId && categoryId) {
      onDropPaperToCategory?.(paperId, categoryId);
    }
  }

  return (
    <DndContext
      sensors={sensors}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActivePaper(null)}
    >
      {children}
      <DragOverlay dropAnimation={null}>
        {activePaper ? (
          <div className="ss-dnd-overlay">
            <Icon name="book" />
            <span>{activePaper.title}</span>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export function DraggablePaperItem({ paperId, paperTitle, children }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: 'paper:' + paperId,
    data: { paperId, paperTitle },
  });

  if (typeof children === 'function') {
    return children({ attributes, listeners, setNodeRef, isDragging });
  }

  return (
    <div
      ref={setNodeRef}
      className={isDragging ? 'ss-dnd-dragging' : undefined}
      data-dragging={isDragging || undefined}
      {...attributes}
      {...listeners}
    >
      {children}
    </div>
  );
}

export function DroppableCategoryTarget({ categoryId, children }) {
  const { setNodeRef, isOver } = useDroppable({
    id: 'cat:' + categoryId,
    data: { categoryId },
  });

  if (typeof children === 'function') {
    return children({ setNodeRef, isOver });
  }

  return (
    <div
      ref={setNodeRef}
      className={isOver ? 'ss-dnd-drop-active' : undefined}
      data-dragover={isOver || undefined}
    >
      {children}
    </div>
  );
}

function SortableChipItem({ id, item, renderItem }) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={['ss-sortable-chip', isDragging && 'is-dragging']
        .filter(Boolean)
        .join(' ')}
      data-dragging={isDragging || undefined}
      {...attributes}
      {...listeners}
    >
      {renderItem
        ? renderItem(item, { isDragging, attributes, listeners })
        : (
          <>
            <Icon name="grip" className="ss-grip-icon" />
            <span>{String(id)}</span>
          </>
        )}
    </div>
  );
}

export function SortableChipList({
  items = [],
  getId,
  onReorder,
  renderItem,
  className = '',
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const ids = useMemo(
    () =>
      items.map(item =>
        getId ? getId(item) : typeof item === 'string' ? item : item?.id,
      ),
    [items, getId],
  );

  function handleDragEnd(event) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = ids.indexOf(active.id);
    const newIndex = ids.indexOf(over.id);
    if (oldIndex < 0 || newIndex < 0) return;
    onReorder?.(arrayMove(ids, oldIndex, newIndex));
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragEnd={handleDragEnd}
    >
      <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
        <div
          className={['ss-sortable-chips', className].filter(Boolean).join(' ')}
        >
          {items.map((item, idx) => (
            <SortableChipItem
              key={ids[idx]}
              id={ids[idx]}
              item={item}
              renderItem={renderItem}
            />
          ))}
        </div>
      </SortableContext>
    </DndContext>
  );
}
