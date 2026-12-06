// 카드 본문 편집기 (Tiptap). [[ 를 치면 다른 카드 색인/제목 자동완성.
import { useEffect, useMemo, useState } from 'react';
import { useEditor, EditorContent, Extension } from '@tiptap/react';
import { Plugin } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/** 본문의 [[색인]]을 링크 모양으로 칠한다(글자는 그대로 두고 겉모양만) */
const WikiLinkHighlight = Extension.create({
  name: 'wikiLinkHighlight',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(state) {
            const decos: Decoration[] = [];
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return;
              for (const m of node.text.matchAll(/\[\[[^\]\n]+\]\]/g)) {
                decos.push(Decoration.inline(pos + m.index!, pos + m.index! + m[0].length, { class: 'wikilink-edit' }));
              }
            });
            return DecorationSet.create(state.doc, decos);
          },
        },
      }),
    ];
  },
});
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { useApp } from '../store';
import { htmlToMarkdown, markdownToHtml, plainText } from '../lib/markdown';

export default function CardEditor({ cardId }: { cardId: string }) {
  const card = useApp((s) => s.bundle!.cards[cardId]);
  const cards = useApp((s) => s.bundle!.cards);
  const updateCard = useApp((s) => s.updateCard);
  const streaming = useApp((s) => s.streaming[cardId]);
  const [query, setQuery] = useState<string | null>(null);
  const [pick, setPick] = useState(0);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [1, 2, 3] }, link: false, codeBlock: false, horizontalRule: false }),
      Placeholder.configure({ placeholder: '내용을 쓰세요. [[ 를 치면 다른 카드를 링크할 수 있어요.' }),
      WikiLinkHighlight,
    ],
    content: markdownToHtml(card.body),
    editable: !streaming,
    onUpdate: ({ editor: ed }) => {
      updateCard(cardId, { body: htmlToMarkdown(ed.getHTML()) });
      const { from } = ed.state.selection;
      const before = ed.state.doc.textBetween(Math.max(0, from - 40), from, '\n');
      const m = before.match(/\[\[([^\]\n]*)$/);
      setQuery(m ? m[1] : null);
      setPick(0);
    },
  });

  // Claude가 답을 쓰는 중이면 바깥 변경을 편집기에 반영
  useEffect(() => {
    if (!editor) return;
    editor.setEditable(!streaming);
    if (streaming || htmlToMarkdown(editor.getHTML()) !== card.body) {
      if (!editor.isFocused) editor.commands.setContent(markdownToHtml(card.body), { emitUpdate: false });
    }
  }, [editor, card.body, streaming]);

  const options = useMemo(() => {
    if (query === null) return [];
    const q = query.toLowerCase();
    return Object.values(cards)
      .filter((c) => c.id !== cardId && (c.index.toLowerCase().includes(q) || c.title.toLowerCase().includes(q)))
      .slice(0, 8);
  }, [query, cards, cardId]);

  const choose = (i: number) => {
    const c = options[i];
    if (!editor || !c || query === null) return;
    const { from } = editor.state.selection;
    editor
      .chain()
      .focus()
      .deleteRange({ from: from - query.length, to: from })
      .insertContent(`${c.index}]] `)
      .run();
    setQuery(null);
  };

  return (
    <div
      className="editor"
      onKeyDownCapture={(e) => {
        if (!options.length) return;
        if (e.key === 'ArrowDown') setPick((p) => (p + 1) % options.length);
        else if (e.key === 'ArrowUp') setPick((p) => (p - 1 + options.length) % options.length);
        else if (e.key === 'Enter' || e.key === 'Tab') choose(pick);
        else if (e.key === 'Escape') setQuery(null);
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <EditorContent editor={editor} />
      {options.length > 0 && (
        <div className="suggest">
          {options.map((c, i) => (
            <div key={c.id} className={i === pick ? 'on' : ''} onMouseDown={(e) => (e.preventDefault(), choose(i))}>
              <b>{c.index}</b> <span className={c.title ? '' : 'dim'}>{c.title || plainText(c.body).split('\n')[0].slice(0, 30)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
