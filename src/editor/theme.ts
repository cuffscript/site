import { EditorView } from "@codemirror/view";

export const cuffEditorTheme = EditorView.theme({
    "&": {
        color: "var(--cm-fg)",
        backgroundColor: "var(--cm-bg)",
    },
    ".cm-content": {
        caretColor: "var(--cm-cursor)",
        padding: "12px 0",
    },
    ".cm-cursor, .cm-dropCursor": {
        borderLeftColor: "var(--cm-cursor)",
    },
    // The long selector is CodeMirror's own: a shorter one loses to its light default.
    "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground, .cm-content ::selection": {
        backgroundColor: "var(--cm-selection)",
    },
    ".cm-activeLine": {
        backgroundColor: "var(--cm-line-active)",
    },
    ".cm-activeLineGutter": {
        backgroundColor: "var(--cm-line-active)",
    },
    ".cm-gutters": {
        backgroundColor: "var(--cm-gutter-bg)",
        color: "var(--cm-gutter-fg)",
        border: "none",
        borderRight: "1px solid var(--border)",
    },
    ".cm-lineNumbers .cm-gutterElement": {
        padding: "0 12px 0 14px",
        cursor: "pointer",
        userSelect: "none",
    },
    ".cm-matchingBracket, .cm-nonmatchingBracket": {
        backgroundColor: "var(--accent-soft)",
        outline: "1px solid var(--accent)",
    },
    ".cm-searchMatch": {
        backgroundColor: "var(--accent-soft)",
    },
    ".cm-searchMatch-selected": {
        backgroundColor: "var(--cm-selection)",
    },
    ".cm-panels": {
        backgroundColor: "var(--bg-elevated)",
        color: "var(--text)",
    },
    ".cm-tooltip": {
        backgroundColor: "var(--bg-elevated)",
        color: "var(--text)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-sm)",
        boxShadow: "var(--shadow)",
    },
    ".cm-signature": {
        maxWidth: "min(36rem, calc(100vw - 16px))",
        boxSizing: "border-box",
        padding: "6px 10px",
        overflowWrap: "anywhere",
    },
    ".cm-signature-call, .cm-signature-doc code": {
        fontFamily: "var(--font-mono)",
    },
    ".cm-signature-call": {
        fontSize: "13px",
    },
    ".cm-signature-call strong": {
        color: "var(--accent)",
        fontWeight: 700,
    },
    ".cm-signature-doc": {
        marginTop: "3px",
        color: "var(--text-muted)",
        fontFamily: "var(--font-ui)",
        fontSize: "12.5px",
        lineHeight: 1.45,
    },
    ".cm-lintRange-error": {
        backgroundImage: "none",
        textDecoration: "underline wavy var(--danger) 1px",
        textDecorationSkipInk: "none",
        textUnderlineOffset: "3px",
    },
    ".cm-lintRange-active": {
        backgroundColor: "transparent",
    },
    ".cm-diagnostic.cm-diagnostic-error": {
        padding: "6px 10px",
        borderLeft: "3px solid var(--danger)",
    },
    ".cm-problem": {
        maxWidth: "min(32rem, calc(100vw - 32px))",
        fontFamily: "var(--font-ui)",
        fontSize: "13px",
        lineHeight: 1.45,
        whiteSpace: "pre-wrap",
        overflowWrap: "anywhere",
    },
    ".cm-problem-hint": {
        marginTop: "3px",
        color: "var(--text-muted)",
        fontSize: "12.5px",
    },
    ".cm-problem a": {
        color: "var(--accent)",
        fontFamily: "var(--font-mono)",
        fontSize: "12px",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul": {
        maxHeight: "min(18em, 45vh)",
        maxWidth: "min(480px, calc(100vw - 16px))",
        fontFamily: "var(--font-mono)",
        fontSize: "13px",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li": {
        padding: "3px 10px",
        overflow: "hidden",
        textOverflow: "ellipsis",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]": {
        backgroundColor: "var(--accent-soft)",
        color: "var(--text)",
    },
    ".cm-tooltip.cm-tooltip-autocomplete > ul > completion-section": {
        padding: "6px 10px 3px",
        borderBottom: "1px solid var(--border)",
        color: "var(--text-muted)",
        fontFamily: "var(--font-ui)",
        fontSize: "11.5px",
        fontWeight: 600,
        opacity: 1,
    },
    ".cm-completionMatchedText": {
        color: "var(--accent)",
        fontWeight: 700,
        textDecoration: "none",
    },
    ".cm-completionDetail": {
        color: "var(--text-muted)",
        fontStyle: "normal",
        marginLeft: "0",
    },
    ".cm-tooltip.cm-completionInfo": {
        padding: "5px 10px 7px",
    },
    // With no room beside the list the description would cover it. The parameter hint shows it after the choice.
    ".cm-completionInfo.cm-completionInfo-left-narrow, .cm-completionInfo.cm-completionInfo-right-narrow": {
        visibility: "hidden",
    },
});
