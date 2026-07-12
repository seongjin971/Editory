"use client";

import CharacterCount from "@tiptap/extension-character-count";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import Underline from "@tiptap/extension-underline";
import { EditorContent, type Editor, type JSONContent, useEditor } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import StarterKit from "@tiptap/starter-kit";
import {
  Bold,
  Eraser,
  Italic,
  List,
  ListOrdered,
  Quote,
  Strikethrough,
  Underline as UnderlineIcon,
} from "lucide-react";
import { useEffect, useMemo, useRef, type CSSProperties } from "react";
import { ToolbarButton } from "@/components/editor/toolbar-button";
import type { EditorSettings } from "@/lib/editor-settings";

export type RichEditorSnapshot = {
  body: string;
  contentHtml: string;
  contentJson: string;
};

export function RichManuscriptEditor({
  bubbleToolbar = false,
  fillViewport = false,
  initialContent,
  onChange,
  onEditorReady,
  onEscapeFocusMode,
  onSaveShortcut,
  settings,
}: {
  bubbleToolbar?: boolean;
  fillViewport?: boolean;
  initialContent: JSONContent | string;
  onChange: (snapshot: RichEditorSnapshot) => void;
  onEditorReady: (editor: Editor | null) => void;
  onEscapeFocusMode: () => void;
  onSaveShortcut: () => void;
  settings: EditorSettings;
}) {
  const onEscapeFocusModeRef = useRef(onEscapeFocusMode);
  const onSaveShortcutRef = useRef(onSaveShortcut);

  useEffect(() => {
    onEscapeFocusModeRef.current = onEscapeFocusMode;
    onSaveShortcutRef.current = onSaveShortcut;
  }, [onEscapeFocusMode, onSaveShortcut]);

  const extensions = useMemo(
    () => [
      StarterKit.configure({
        underline: false,
      }),
      Underline,
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Placeholder.configure({
        placeholder:
          "이 장면에서 무슨 일이 벌어지나요? 인물, 갈등, 결과를 자유롭게 적어보세요.",
      }),
      CharacterCount,
    ],
    [],
  );
  const editorProps = useMemo(
    () => ({
      attributes: {
        class: "story-editor-content",
        style: "min-height: var(--editor-min-height, 680px)",
      },
      handleKeyDown: (_view: unknown, event: KeyboardEvent) => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
          event.preventDefault();
          onSaveShortcutRef.current();
          return true;
        }

        if (event.key === "Escape") {
          onEscapeFocusModeRef.current();
          return false;
        }

        return false;
      },
    }),
    [],
  );
  const editor = useEditor({
    immediatelyRender: false,
    extensions,
    content: initialContent,
    editorProps,
    onCreate: ({ editor }) => {
      onEditorReady(editor);
    },
    onUpdate: ({ editor }) => {
      onChange(makeSnapshot(editor));
    },
    onDestroy: () => {
      onEditorReady(null);
    },
  });

  const style = {
    "--editor-document-width": `${settings.documentWidth}px`,
    "--editor-font-size": `${settings.fontSize}px`,
    "--editor-min-height": fillViewport ? "calc(100vh - 56px)" : "680px",
    "--editor-line-height": settings.lineHeight,
    "--editor-paragraph-spacing": `${settings.paragraphSpacing}px`,
    "--editor-font-family": fontFamilyValue(settings.fontFamily),
  } as CSSProperties;

  return (
    <div className="story-editor-shell" style={style}>
      {bubbleToolbar && editor ? (
        <BubbleMenu
          className="flex items-center gap-0.5 rounded-xl border border-[var(--line)] bg-white p-1 shadow-xl"
          editor={editor}
          options={{ offset: 8, placement: "top" }}
        >
          <ToolbarButton
            active={editor.isActive("bold")}
            label="굵게"
            onClick={() => editor.chain().focus().toggleBold().run()}
          >
            <Bold aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            active={editor.isActive("italic")}
            label="기울임"
            onClick={() => editor.chain().focus().toggleItalic().run()}
          >
            <Italic aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            active={editor.isActive("underline")}
            label="밑줄"
            onClick={() => editor.chain().focus().toggleUnderline().run()}
          >
            <UnderlineIcon aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            active={editor.isActive("strike")}
            label="취소선"
            onClick={() => editor.chain().focus().toggleStrike().run()}
          >
            <Strikethrough aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[var(--line)]" />
          <ToolbarButton
            active={editor.isActive("blockquote")}
            label="인용"
            onClick={() => editor.chain().focus().toggleBlockquote().run()}
          >
            <Quote aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            active={editor.isActive("bulletList")}
            label="글머리 목록"
            onClick={() => editor.chain().focus().toggleBulletList().run()}
          >
            <List aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <ToolbarButton
            active={editor.isActive("orderedList")}
            label="번호 목록"
            onClick={() => editor.chain().focus().toggleOrderedList().run()}
          >
            <ListOrdered aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
          <span aria-hidden="true" className="mx-0.5 h-5 w-px bg-[var(--line)]" />
          <ToolbarButton
            label="서식 지우기"
            onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
          >
            <Eraser aria-hidden="true" className="h-4 w-4" />
          </ToolbarButton>
        </BubbleMenu>
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}

function makeSnapshot(editor: Editor): RichEditorSnapshot {
  return {
    body: editor.getText(),
    contentHtml: editor.getHTML(),
    contentJson: JSON.stringify(editor.getJSON()),
  };
}

function fontFamilyValue(fontFamily: EditorSettings["fontFamily"]) {
  const families = {
    system:
      'var(--font-geist-sans), "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
    serif:
      '"Nanum Myeongjo", "Batang", "AppleMyungjo", "Times New Roman", serif',
    sans: 'var(--font-geist-sans), "Apple SD Gothic Neo", "Malgun Gothic", sans-serif',
    mono: 'var(--font-geist-mono), "Cascadia Mono", Consolas, monospace',
  };

  return families[fontFamily];
}
