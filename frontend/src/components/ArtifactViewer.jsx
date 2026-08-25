import React, { useState, useMemo } from 'react';

// ARTIFACT VIEWER COMPONENT 
export default function ArtifactViewer({
  artifact,
  onClose,
  widthPercent,
  onResizeStart
}) {
  const [viewMode, setViewMode] = useState('preview'); // 'preview' | 'code'
  const [copied, setCopied] = useState(false);

  if (!artifact) return null;

  // CONTENT SANITIZATION & NORMALIZATION
  const sanitizedContent = useMemo(() => {
    let rawText = artifact.content || '';
    // Strip accidental code block markers from markdown
    rawText = rawText.replace(/^```[a-zA-Z]*\n?/, '').replace(/\n?```$/, '').trim();
    return rawText;
  }, [artifact.content]);

  // Build isolated HTML payload with injected Tailwind styling
  const srcDocPayload = useMemo(() => {
    const isFullHtmlDoc =
      sanitizedContent.toLowerCase().includes('<html') ||
      sanitizedContent.toLowerCase().includes('<!doctype');

    if (isFullHtmlDoc) {
      return sanitizedContent;
    }

    // Wrap snippet into a self-contained responsive HTML sandbox
    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <script src="[https://cdn.tailwindcss.com](https://cdn.tailwindcss.com)"></script>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      margin: 0;
      padding: 1.5rem;
      background-color: #f8fafc;
      color: #0f172a;
      min-height: 100vh;
    }
  </style>
</head>
<body>
  ${sanitizedContent}
</body>
</html>`;
  }, [sanitizedContent]);


  // CLIPBOARD ACTION
  const handleCopyCode = () => {
    navigator.clipboard.writeText(sanitizedContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };


  // RENDER SPLIT PANE
  return (
    <div
      style={{ width: `${widthPercent}%` }}
      className="h-full relative flex flex-col border-l border-gray-800 bg-[#0b0f19] shadow-2xl shrink-0 select-none"
    >
      {/* 1. DRAGGABLE RESIZER HANDLE (LEFT BORDER) */}
      <div
        onMouseDown={onResizeStart}
        title="Drag left or right to resize panel"
        className="absolute top-0 -left-1.5 w-3 h-full cursor-col-resize hover:bg-indigo-500/50 transition-colors z-50 flex items-center justify-center group"
      >
        <div className="w-0.5 h-8 bg-gray-600 group-hover:bg-indigo-400 rounded-full"></div>
      </div>

      {/* 2. TOP ACTION HEADER */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-800/80 bg-[#0d1322] shrink-0">
        
        {/* Title & Metadata Badge */}
        <div className="flex items-center gap-2 overflow-hidden">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-400 uppercase tracking-wider border border-indigo-500/20">
            {artifact.type || 'HTML'}
          </span>
          <h3 className="text-xs font-semibold text-gray-200 truncate max-w-[150px] sm:max-w-xs">
            {artifact.title || 'Generated UI'}
          </h3>
          <span className="text-[10px] text-gray-500 hidden sm:inline">
            ({Math.round(widthPercent)}% width)
          </span>
        </div>

        {/* Action Controls (Preview, Code, Copy, Close) */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="bg-gray-800/80 p-0.5 rounded-lg border border-gray-700/50 flex">
            <button
              onClick={() => setViewMode('preview')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                viewMode === 'preview'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              Preview
            </button>
            <button
              onClick={() => setViewMode('code')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition ${
                viewMode === 'code'
                  ? 'bg-indigo-600 text-white shadow'
                  : 'text-gray-400 hover:text-gray-200'
              }`}
            >
              Code
            </button>
          </div>

          <button
            onClick={handleCopyCode}
            className="px-2.5 py-1 text-xs font-medium text-gray-300 hover:text-white rounded-lg bg-gray-800 hover:bg-gray-700 border border-gray-700 transition"
          >
            {copied ? '✓ Copied' : 'Copy'}
          </button>

          <button
            onClick={onClose}
            className="w-7 h-7 flex items-center justify-center text-xs text-gray-400 hover:text-white rounded-lg hover:bg-gray-800 transition"
            title="Close Artifact Panel"
          >
            ✕
          </button>
        </div>
      </div>

      {/* 3. MAIN PREVIEW CANVAS / CODE INSPECTOR */}
      <div className="flex-1 p-3 overflow-hidden bg-[#070b14]">
        {viewMode === 'preview' ? (
          <iframe
            key={artifact.title + artifact.content?.length}
            title="Artifact Preview"
            srcDoc={srcDocPayload}
            sandbox="allow-scripts allow-same-origin allow-forms"
            className="w-full h-full rounded-xl bg-white border border-gray-800 shadow-2xl"
          />
        ) : (
          <pre className="p-4 rounded-xl bg-[#0d1322] text-indigo-300 font-mono text-xs overflow-auto h-full border border-gray-800 shadow-inner">
            <code>{sanitizedContent}</code>
          </pre>
        )}
      </div>
    </div>
  );
}