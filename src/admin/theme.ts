export const ADMIN_STYLES = String.raw`
:root{color-scheme:light;--blue:#08758a;--orange:#895500;--green:#08734f;--ink:#20252b;--muted:#59636e;--line:#d5dce0;--control-line:#71818b;--bg:#f4f6f7;--surface:#fff;--field:#fff;--secondary:#e9eef0;--accent-surface:#e0f4f7;--primary-ink:#fff;--good-ink:#08734f;--warn-ink:#895500;--danger:#b4233b;--radius:16px;--button-radius:10px;--field-radius:8px;--gap:12px;--panel-padding:20px;--body-size:14px;--small-size:13px;--title-size:22px;--heading-size:17.5px;--motion:150ms}
:root[data-theme="dark"]{color-scheme:dark;--blue:#22d3ee;--orange:#fbbf24;--green:#34d399;--ink:#e8e8ea;--muted:#a1a1aa;--line:#2b2b31;--control-line:#71717a;--bg:#0a0a0b;--surface:#131316;--field:#1c1c21;--secondary:#1c1c21;--accent-surface:#123036;--primary-ink:#06282e;--good-ink:#34d399;--warn-ink:#fbbf24;--danger:#fda4af}
*{box-sizing:border-box;scrollbar-color:var(--control-line) var(--bg);scrollbar-width:thin}
body{margin:0;font-family:Pretendard,"Segoe UI","Malgun Gothic",system-ui,sans-serif;font-size:var(--body-size);color:var(--ink);background:var(--bg);line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
::selection{background:var(--accent-surface);color:var(--ink)}
a{color:var(--blue);text-underline-offset:.2em;text-decoration-thickness:1px}
.app-header{background:var(--bg);border-bottom:1px solid var(--line);padding:20px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}
.brand{display:flex;align-items:center;gap:12px;min-width:0;flex:1}.brand-copy{min-width:0}.brand-copy p{margin:2px 0 0;color:var(--muted);font-size:var(--small-size)}
h1{font-size:var(--title-size);letter-spacing:.12em;line-height:1.4;margin:0;font-weight:700}.logo{display:block;border-radius:var(--button-radius);flex:none}
.header-status{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.section-nav{display:flex;gap:8px;flex-wrap:wrap;align-items:center;padding:8px 24px;border-bottom:1px solid var(--line);background:var(--surface)}
.section-nav a{display:inline-flex;align-items:center;min-height:44px;padding:8px 12px;border-radius:var(--button-radius);color:var(--muted);font-weight:600;text-decoration:none;transition:color var(--motion),background-color var(--motion)}
.section-nav a:hover,.section-nav a:active{color:var(--blue);background:var(--accent-surface)}
main{max-width:1600px;margin:0 auto;padding:16px 24px 32px;min-width:0}.dashboard{display:grid;grid-template-columns:minmax(0,1fr) 360px;align-items:start;gap:var(--gap)}
.workspace,.settings-rail{display:grid;gap:var(--gap);min-width:0}.settings-rail{align-content:start}
section{min-width:0;background:var(--surface);border:1px solid var(--line);border-radius:var(--radius);padding:var(--panel-padding);scroll-margin-top:16px}
h2{font-size:var(--heading-size);line-height:1.4;font-weight:600;letter-spacing:.02em;margin:0 calc(-1 * var(--panel-padding)) 20px;padding:0 var(--panel-padding) 16px;border-bottom:1px solid var(--line)}
p{margin:12px 0;max-width:75ch}p:last-child{margin-bottom:0}.settings-rail p{max-width:100%}
.pill{display:inline-flex;gap:8px;align-items:center;max-width:100%;border-radius:999px;padding:4px 10px;font-size:12px;font-weight:600;border:1px solid var(--line);background:var(--secondary);line-height:1.6}
.pill.ok::before,.pill.warn::before,.pill.bad::before{content:"";width:6px;height:6px;border-radius:50%;background:currentColor;flex:none}.ok{color:var(--good-ink)}.warn{color:var(--warn-ink)}.bad{color:var(--danger)}
#projects th:first-child,#projects td:first-child{min-width:110px}table{width:100%;min-width:680px;border-collapse:collapse;font-size:var(--small-size)}td,th{border-top:1px solid var(--line);padding:12px 8px;text-align:left;vertical-align:top;font-variant-numeric:tabular-nums}th{color:var(--muted);font-weight:600}tbody tr:hover{background:var(--secondary)}
button{font:inherit;font-weight:600;white-space:nowrap;min-height:44px;border-radius:var(--button-radius);border:1px solid var(--control-line);background:var(--field);color:var(--ink);padding:8px 12px;cursor:pointer;transition:background-color var(--motion),color var(--motion),border-color var(--motion)}
button:hover:not(:disabled){background:var(--accent-surface);color:var(--blue)}button:active:not(:disabled){background:var(--secondary)}button.primary{color:var(--blue);background:var(--accent-surface);border-color:var(--control-line)}
#connection{background:var(--blue);color:var(--primary-ink);border-color:var(--blue);min-width:180px}#connection:hover:not(:disabled){background:var(--accent-surface);color:var(--blue)}
button.danger{color:var(--danger)}button:disabled{color:var(--muted);background:var(--secondary);border-color:var(--line);cursor:not-allowed}
:where(button,a,input,select,textarea,summary):focus-visible{outline:3px solid var(--orange);outline-offset:3px}section:focus{outline:none}
input,select,textarea{font:inherit;min-height:44px;padding:8px 10px;border:1px solid var(--control-line);border-radius:var(--field-radius);background:var(--field);color:var(--ink);caret-color:var(--blue);max-width:100%}
input[type=checkbox]{min-height:24px;min-width:24px;vertical-align:middle;accent-color:var(--blue);margin:0 8px 0 0}input::placeholder,textarea::placeholder{color:var(--muted)}
label{max-width:100%;min-width:0}#localAddressField{width:100%}#bAddresses{display:block;width:100%;resize:vertical}
code,.mono{font-family:Consolas,monospace;font-size:var(--small-size);overflow-wrap:anywhere}.muted{color:var(--muted);font-size:var(--small-size)}.code{font:700 22px Consolas,monospace;letter-spacing:3px;color:var(--blue)}.nowrap{white-space:nowrap}
#projects,#approvals,#ops,#oauth{overflow-x:auto}.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}.row label{display:inline-flex;gap:8px;align-items:center;flex-wrap:wrap}.empty{color:var(--muted);padding:12px 0}
#msg{margin:0;min-height:0}#msg:not(:empty){margin:0 0 16px;padding:12px 16px;background:var(--surface);border-radius:var(--field-radius);border:1px solid var(--line)}
.safety-actions{margin-top:20px;padding-top:16px;border-top:1px solid var(--line)}summary{cursor:pointer;min-height:44px;padding:8px 0;font-weight:600}details{margin-top:16px}#browserProbe{min-width:220px}#profileForm{margin-top:16px}#browserInstallation{font-variant-numeric:tabular-nums}
.skip-link{position:absolute;top:8px;left:8px;transform:translateY(-180%);z-index:2;background:var(--surface);padding:12px}.skip-link:focus{transform:none}
@media(max-width:1079px){.dashboard{grid-template-columns:minmax(0,1fr)}.settings-rail{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:639px){:root{--panel-padding:16px}.app-header{padding:16px;gap:12px}.brand{flex-basis:100%}h1{font-size:var(--title-size);letter-spacing:.06em}.section-nav{padding:8px}.section-nav a{padding:8px}main{padding:12px 12px 24px}.settings-rail{grid-template-columns:minmax(0,1fr)}.row label{width:100%}#root,#pname,#bOrigins{width:100%}.header-status{flex:1}.safety-actions button{white-space:normal}.nowrap{white-space:normal}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;
