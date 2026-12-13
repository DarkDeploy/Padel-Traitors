import { useState, type FormEvent } from 'react';
import { MAX_NAME_LENGTH } from '../game';
import type { Player } from '../types';

interface Props {
  players: Player[];
  onAdd: (name: string) => string | null;
  onRename: (id: string, name: string) => string | null;
  onRemove: (id: string) => void;
  /** Surfaces add/rename problems (duplicate names) to the parent. */
  onError: (error: string | null) => void;
}

/** Add, rename (tap the name) and remove players. Shared by both modes. */
export default function PlayerList({ players, onAdd, onRename, onRemove, onError }: Props) {
  const [name, setName] = useState('');

  function submit(e: FormEvent) {
    e.preventDefault();
    const err = onAdd(name);
    onError(err);
    if (!err) setName('');
  }

  return (
    <>
      <form className="add-form" onSubmit={submit}>
        <label className="sr-only" htmlFor="new-player">
          Player name
        </label>
        <input
          id="new-player"
          value={name}
          maxLength={MAX_NAME_LENGTH}
          placeholder="Player name"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          autoCapitalize="words"
          enterKeyHint="done"
          onChange={(e) => {
            setName(e.target.value);
            onError(null);
          }}
        />
        <button className="btn btn-primary" type="submit" disabled={!name.trim()}>
          Add
        </button>
      </form>

      {players.length > 0 && (
        <ul className="player-list">
          {players.map((p) => (
            <PlayerRow key={p.id} player={p} onRename={onRename} onRemove={onRemove} onError={onError} />
          ))}
        </ul>
      )}
    </>
  );
}

function PlayerRow({
  player,
  onRename,
  onRemove,
  onError,
}: {
  player: Player;
  onRename: Props['onRename'];
  onRemove: Props['onRemove'];
  onError: Props['onError'];
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(player.name);

  function save(e?: FormEvent) {
    e?.preventDefault();
    // An emptied name just cancels the edit.
    if (!draft.trim()) {
      onError(null);
      setEditing(false);
      return;
    }
    const err = onRename(player.id, draft);
    onError(err);
    if (!err) setEditing(false);
  }

  if (editing) {
    return (
      <li className="player">
        <form className="rename-form" onSubmit={save}>
          <label className="sr-only" htmlFor={`edit-${player.id}`}>
            Edit name for {player.name}
          </label>
          <input
            id={`edit-${player.id}`}
            value={draft}
            maxLength={MAX_NAME_LENGTH}
            autoFocus
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            autoCapitalize="words"
            enterKeyHint="done"
            onChange={(e) => setDraft(e.target.value)}
            onBlur={() => save()}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                onError(null);
                setEditing(false);
              }
            }}
          />
        </form>
      </li>
    );
  }

  return (
    <li className="player">
      <span className="avatar" aria-hidden="true">
        {(Array.from(player.name.trim())[0] ?? '').toUpperCase()}
      </span>
      <button
        className="player-name"
        aria-label={`Edit ${player.name}`}
        onClick={() => {
          setDraft(player.name);
          setEditing(true);
        }}
      >
        {player.name}
      </button>
      <button className="btn btn-icon" aria-label={`Remove ${player.name}`} onClick={() => onRemove(player.id)}>
        ×
      </button>
    </li>
  );
}
