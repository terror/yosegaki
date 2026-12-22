import { Avatar } from '@/components/avatar';
import { Reveal } from '@/components/reveal';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { describeTime } from '@/lib/describe';
import { describeHunk, quote } from '@/lib/hunks';
import { enter, fade } from '@/lib/motion';
import type { Person } from '@/lib/person';
import type { Comment, Review, Suggestion } from '@/lib/review';
import { hasCommandModifier } from '@/lib/shortcuts';
import { cn } from '@/lib/utils';
import { XIcon } from 'lucide-react';
import { AnimatePresence } from 'motion/react';
import * as m from 'motion/react-m';
import { type ReactNode, useEffect, useRef, useState } from 'react';

function Card({
  active,
  children,
  label,
}: {
  active: boolean;
  children: ReactNode;
  label: string;
}) {
  const card = useRef<HTMLElement>(null);

  useEffect(() => {
    if (active) {
      card.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [active]);

  return (
    <m.section
      {...enter}
      aria-current={active}
      aria-label={label}
      className='flex shrink-0 scroll-m-4 flex-col gap-2.5 rounded-xl bg-popover p-3.5 shadow-popover aria-current:outline-2 aria-current:outline-foreground'
      layout='position'
      ref={card}
    >
      {children}
    </m.section>
  );
}

function Byline({ author, detail }: { author: Person; detail: string }) {
  return (
    <div className='flex items-center gap-2'>
      <Avatar {...author} />
      <span className='min-w-0 flex-1 truncate font-medium'>{author.name}</span>
      <span className='shrink-0 text-caption text-muted-foreground'>
        {detail}
      </span>
    </div>
  );
}

function Compose({
  label,
  onCancel,
  onSubmit,
  submit,
}: {
  label: string;
  onCancel: () => void;
  onSubmit: (body: string) => void;
  submit: string;
}) {
  const [body, setBody] = useState('');

  const field = useRef<HTMLTextAreaElement>(null);

  const next = body.trim();

  useEffect(() => {
    field.current?.focus();
  }, []);

  return (
    <form
      className='flex flex-col gap-2.5'
      onSubmit={(event) => {
        event.preventDefault();

        if (next) {
          onSubmit(next);
        }
      }}
    >
      <Textarea
        aria-label={label}
        onChange={(event) => {
          setBody(event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && hasCommandModifier(event.nativeEvent)) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }}
        ref={field}
        value={body}
      />
      <div className='flex gap-2'>
        <Button className='pointer-coarse:h-11' disabled={!next} type='submit'>
          {submit}
        </Button>
        <Button
          className='pointer-coarse:h-11'
          onClick={onCancel}
          variant='ghost'
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

function Quote({ onClick, text }: { onClick?: () => void; text: string }) {
  return onClick ? (
    <button
      className='cursor-pointer rounded-sm text-left text-caption text-muted-foreground hover:text-foreground'
      onClick={onClick}
      type='button'
    >
      {text}
    </button>
  ) : (
    <p className='text-caption text-muted-foreground'>{text}</p>
  );
}

function CommentCard({
  active,
  comment: {
    author,
    body,
    from,
    id,
    quote: text,
    replies,
    resolved,
    timestamp,
    to,
  },
  readOnly,
  review,
}: {
  active: boolean;
  comment: Comment;
  readOnly: boolean;
  review: Review;
}) {
  const [replying, setReplying] = useState(false);

  return (
    <Card active={active} label={`Comment by ${author.name}`}>
      <Byline author={author} detail={describeTime(timestamp)} />
      {from < to ? (
        <Quote
          onClick={() => {
            review.activate(id);
          }}
          text={quote(text)}
        />
      ) : (
        <Quote text={`${quote(text)} was deleted`} />
      )}
      <p className='wrap-break-word whitespace-pre-wrap'>{body}</p>
      <AnimatePresence initial={false}>
        {replies.map(({ author, body, id, timestamp }) => (
          <Reveal axis='height' key={id}>
            <div className='flex flex-col gap-1'>
              <Byline author={author} detail={describeTime(timestamp)} />
              <p className='pl-8.5 wrap-break-word whitespace-pre-wrap'>
                {body}
              </p>
            </div>
          </Reveal>
        ))}
      </AnimatePresence>
      <div>
        <AnimatePresence initial={false}>
          {replying ? (
            <Reveal axis='height' key='compose'>
              <Compose
                label='Reply'
                onCancel={() => {
                  setReplying(false);
                }}
                onSubmit={(body) => {
                  review.reply(id, body);
                  setReplying(false);
                }}
                submit='Reply'
              />
            </Reveal>
          ) : readOnly ? null : (
            <Reveal axis='height' key='actions'>
              <div className='flex gap-2'>
                {!resolved && (
                  <Button
                    className='pointer-coarse:h-11'
                    onClick={() => {
                      setReplying(true);
                    }}
                    variant='outline'
                  >
                    Reply
                  </Button>
                )}
                <Button
                  className='pointer-coarse:h-11'
                  onClick={() => {
                    review.setResolved(id, !resolved);
                  }}
                  variant='ghost'
                >
                  {resolved ? 'Reopen' : 'Resolve'}
                </Button>
              </div>
            </Reveal>
          )}
        </AnimatePresence>
      </div>
    </Card>
  );
}

function SuggestionCard({
  active,
  readOnly,
  review,
  suggestion: { author, hunks, id, note },
}: {
  active: boolean;
  readOnly: boolean;
  review: Review;
  suggestion: Suggestion;
}) {
  return (
    <Card active={active} label={`Suggestion by ${author.name}`}>
      <Byline author={author} detail='Suggestion' />
      {note && <p className='wrap-break-word whitespace-pre-wrap'>{note}</p>}
      {hunks.length > 0 ? (
        <ul className='flex flex-col gap-1'>
          {hunks.map((hunk) => (
            <li className='flex' key={hunk.from}>
              <Quote
                onClick={() => {
                  review.activate(id);
                }}
                text={describeHunk(hunk)}
              />
            </li>
          ))}
        </ul>
      ) : (
        <Quote text='This no longer changes anything.' />
      )}
      {!readOnly && (
        <div className='flex gap-2'>
          {hunks.length > 0 && (
            <Button
              className='pointer-coarse:h-11'
              onClick={() => {
                review.accept(id);
              }}
              variant='outline'
            >
              Accept
            </Button>
          )}
          <Button
            className='pointer-coarse:h-11'
            onClick={() => {
              review.dismiss(id);
            }}
            variant='ghost'
          >
            Dismiss
          </Button>
        </div>
      )}
    </Card>
  );
}

export function ReviewPanel({
  className,
  readOnly,
  review,
  snapshot: { active, comments, composing, suggestions },
}: {
  className?: string;
  readOnly: boolean;
  review: Review;
  snapshot: ReturnType<Review['getSnapshot']>;
}) {
  const [showResolved, setShowResolved] = useState(false);

  const resolved = comments.filter(({ resolved }) => resolved);

  const items = [
    ...suggestions.map((suggestion) => ({
      card: (
        <SuggestionCard
          active={suggestion.id === active}
          key={suggestion.id}
          readOnly={readOnly}
          review={review}
          suggestion={suggestion}
        />
      ),
      from: suggestion.hunks.at(0)?.from ?? 0,
    })),
    ...comments
      .filter(({ resolved }) => !resolved)
      .map((comment) => ({
        card: (
          <CommentCard
            active={comment.id === active}
            comment={comment}
            key={comment.id}
            readOnly={readOnly}
            review={review}
          />
        ),
        from: comment.from,
      })),
  ].toSorted((a, b) => a.from - b.from);

  return (
    <aside
      aria-label='Comments and suggestions'
      className={cn(
        'flex w-84 shrink-0 flex-col gap-3 overflow-y-auto p-4 pl-1 max-md:absolute max-md:inset-0 max-md:z-10 max-md:w-full max-md:bg-background max-md:pl-4',
        className
      )}
    >
      <div className='flex items-center justify-between'>
        <h2 className='font-medium'>Comments and suggestions</h2>
        <Button
          aria-label='Close comments'
          className='pointer-coarse:size-11'
          onClick={() => {
            review.cancel();
            review.setOpen(false);
          }}
          size='icon'
          variant='ghost'
        >
          <XIcon strokeWidth={1.75} />
        </Button>
      </div>
      <AnimatePresence initial={false} mode='popLayout'>
        {composing && (
          <Card active key='compose' label='New comment'>
            <Quote text={quote(composing.quote)} />
            <Compose
              label='Comment'
              onCancel={() => {
                review.cancel();
              }}
              onSubmit={(body) => {
                review.comment(body);
              }}
              submit='Comment'
            />
          </Card>
        )}
        {items.map(({ card }) => card)}
        {items.length === 0 && !composing && (
          <m.p {...fade} className='text-muted-foreground' key='empty'>
            {readOnly
              ? 'No comments or suggestions.'
              : 'Select some text to comment on it or suggest an edit.'}
          </m.p>
        )}
        {resolved.length > 0 && (
          <m.div
            {...fade}
            className='self-start'
            key='resolved'
            layout='position'
          >
            <Button
              aria-expanded={showResolved}
              className='pointer-coarse:h-11'
              onClick={() => {
                setShowResolved(!showResolved);
              }}
              variant='ghost'
            >
              {showResolved ? 'Hide resolved' : 'Show resolved'}
            </Button>
          </m.div>
        )}
        {showResolved &&
          resolved.map((comment) => (
            <CommentCard
              active={comment.id === active}
              comment={comment}
              key={comment.id}
              readOnly={readOnly}
              review={review}
            />
          ))}
      </AnimatePresence>
    </aside>
  );
}
