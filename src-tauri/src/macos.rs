//! Independent AppKit backdrops beneath the same transparent WKWebView.
use crate::Layout;
use std::cell::OnceCell;

use objc2::{rc::Retained, MainThreadMarker};
use objc2_app_kit::{
    NSAutoresizingMaskOptions, NSGlassEffectView, NSScreen, NSView, NSVisualEffectBlendingMode,
    NSVisualEffectMaterial, NSVisualEffectState, NSVisualEffectView, NSWindow,
    NSWindowOrderingMode,
};
use objc2_foundation::{NSPoint, NSRect, NSSize};
use tauri::WebviewWindow;

const WIDTH: f64 = 640.;
const MIN_HEIGHT: f64 = 58.;
const MAX_HEIGHT: f64 = 548.;

// One main window for the lifetime of the app. Keep the glass alive across
// searches so changing a single result doesn't restart the material effect.
struct Surfaces {
    launcher: Retained<NSView>,
    editor: Retained<NSView>,
    market: Retained<NSView>,
}

thread_local! {
    static SURFACES: OnceCell<Surfaces> = const { OnceCell::new() };
}

fn vibrancy(mtm: MainThreadMarker, radius: f64) -> Retained<NSView> {
    let view = NSVisualEffectView::initWithFrame(mtm.alloc(), NSRect::ZERO);
    view.setMaterial(NSVisualEffectMaterial::Popover);
    view.setBlendingMode(NSVisualEffectBlendingMode::BehindWindow);
    view.setState(NSVisualEffectState::Active);
    view.setWantsLayer(true);
    if let Some(layer) = view.layer() {
        layer.setCornerRadius(radius);
        layer.setMasksToBounds(true);
    }
    Retained::into_super(view)
}

fn glass(mtm: MainThreadMarker, radius: f64) -> Retained<NSView> {
    if objc2::available!(macos = 26.0) {
        let glass = NSGlassEffectView::initWithFrame(mtm.alloc(), NSRect::ZERO);
        glass.setCornerRadius(radius);
        Retained::into_super(glass)
    } else {
        vibrancy(mtm, radius)
    }
}

impl Surfaces {
    fn install(parent: &NSView, mtm: MainThreadMarker) -> Self {
        let launcher = glass(mtm, 26.);
        let editor = vibrancy(mtm, 18.);
        let market = glass(mtm, 23.);
        // Seed even the hidden views before attaching them. A zero-size
        // autoresizing glass view can enlarge the window on its first layout.
        let bounds = parent.bounds();
        for view in [&launcher, &editor, &market] {
            view.setFrame(bounds);
            view.setAutoresizingMask(
                NSAutoresizingMaskOptions::ViewWidthSizable
                    | NSAutoresizingMaskOptions::ViewHeightSizable,
            );
            parent.addSubview_positioned_relativeTo(view, NSWindowOrderingMode::Below, None);
        }
        Self {
            launcher,
            editor,
            market,
        }
    }
}

fn frame(screen: NSRect, launcher: Option<NSRect>, layout: Layout, panel: f64) -> NSRect {
    let (width, height) = match layout {
        Layout::Market => (900., 560.),
        Layout::Editor => (920., 610.),
        Layout::Http => (760., 530.),
        Layout::Library => (960., 640.),
        Layout::Launcher => (WIDTH, panel.clamp(MIN_HEIGHT, MAX_HEIGHT)),
    };
    let width = width.min(screen.size.width);
    let height = height.min(screen.size.height);
    let center = screen.origin.x + (screen.size.width - width) / 2.;
    // AppKit's origin is bottom-left. Add results downwards, keeping the
    // field under the pointer even after moving the launcher to another screen.
    let (x, y) = if layout != Layout::Launcher {
        (center, screen.origin.y + (screen.size.height - height) / 2.)
    } else if let Some(current) = launcher {
        (
            current.origin.x,
            current.origin.y + current.size.height - height,
        )
    } else {
        (center, screen.origin.y + screen.size.height * 0.68 - height)
    };
    let y = y
        .min(screen.origin.y + screen.size.height - height)
        .max(screen.origin.y);
    NSRect::new(
        NSPoint::new(x.round(), y.round()),
        NSSize::new(width, height),
    )
}

pub fn layout(window: &WebviewWindow, layout: Layout, panel_height: u32) -> tauri::Result<()> {
    let expanded = layout != Layout::Launcher;
    if window.is_resizable()? != expanded {
        window.set_resizable(expanded)?;
    }
    window.with_webview(move |webview| {
        let mtm = MainThreadMarker::new().expect("AppKit layout on main thread");
        // SAFETY: with_webview runs on the main thread with the owning NSWindow alive.
        let win = unsafe { &*webview.ns_window().cast::<NSWindow>() };
        let Some(parent) = win.contentView() else {
            return;
        };
        let Some(screen) = win.screen().or_else(|| NSScreen::mainScreen(mtm)) else {
            return;
        };
        let panel = panel_height as f64;
        let launcher = SURFACES.with(|cell| {
            cell.get()
                .filter(|views| !views.launcher.isHidden())
                .map(|_| win.frame())
        });
        let rect = frame(screen.visibleFrame(), launcher, layout, panel);
        win.setMinSize(NSSize::new(WIDTH, if expanded { 380. } else { MIN_HEIGHT }));
        win.setFrame_display(rect, false);
        SURFACES.with(|cell| {
            let views = cell.get_or_init(|| Surfaces::install(&parent, mtm));
            views
                .editor
                .setHidden(!matches!(layout, Layout::Editor | Layout::Http));
            views.market.setHidden(!matches!(
                layout,
                Layout::Market | Layout::Http | Layout::Library
            ));
            views.launcher.setHidden(expanded);
            // Keep the compact title bar pinned to the top on manual resize.
            let vertical = match layout {
                Layout::Http if parent.isFlipped() => NSAutoresizingMaskOptions::ViewMaxYMargin,
                Layout::Http => NSAutoresizingMaskOptions::ViewMinYMargin,
                _ => NSAutoresizingMaskOptions::ViewHeightSizable,
            };
            views
                .market
                .setAutoresizingMask(NSAutoresizingMaskOptions::ViewWidthSizable | vertical);
            let active = match layout {
                Layout::Launcher => &views.launcher,
                Layout::Market | Layout::Library => &views.market,
                Layout::Editor => &views.editor,
                Layout::Http => {
                    // Match the 56 pt title bar and 10 pt gap in the compact HTTP view.
                    let mut work = parent.bounds();
                    work.size.height -= 66.;
                    let mut bar = parent.bounds();
                    bar.size.height = 56.;
                    if parent.isFlipped() {
                        work.origin.y += 66.;
                    } else {
                        bar.origin.y += work.size.height + 10.;
                    }
                    views.market.setFrame(bar);
                    views.editor.setFrame(work);
                    return;
                }
            };
            active.setFrame(parent.bounds());
        });
        win.invalidateShadow();
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn launcher_uses_the_whole_measured_panel_height() {
        let screen = NSRect::new(NSPoint::new(0., 0.), NSSize::new(1440., 900.));
        for (panel, expected) in [
            (0., MIN_HEIGHT),
            (139., 139.),
            (226., 226.),
            (900., MAX_HEIGHT),
        ] {
            let rect = frame(screen, None, Layout::Launcher, panel);
            assert_eq!(rect.size, NSSize::new(WIDTH, expected));
        }
    }

    #[test]
    fn expansion_preserves_the_search_bar_on_a_secondary_monitor() {
        let screen = NSRect::new(NSPoint::new(-1440., 30.), NSSize::new(1440., 900.));
        let bar = frame(screen, None, Layout::Launcher, 0.);
        assert_eq!(bar.origin.x, -1040.);
        assert_eq!(bar.size.height, MIN_HEIGHT);
        let results = frame(screen, Some(bar), Layout::Launcher, 462.);
        assert_eq!(results.size.height, 462.);
        assert_eq!(
            results.origin.y + results.size.height,
            bar.origin.y + bar.size.height
        );
        assert_eq!(frame(screen, Some(results), Layout::Launcher, 0.), bar);
    }

    #[test]
    fn market_centers_on_the_current_screen_and_fits_small_displays() {
        let screen = NSRect::new(NSPoint::new(-1440., 30.), NSSize::new(1440., 900.));
        let market = frame(screen, None, Layout::Market, 0.);
        assert_eq!(market.origin, NSPoint::new(-1170., 200.));
        let small = NSRect::new(NSPoint::new(0., 60.), NSSize::new(800., 510.));
        assert_eq!(frame(small, None, Layout::Market, 0.), small);
    }

    #[test]
    fn results_stay_above_the_dock_after_dragging() {
        let screen = NSRect::new(NSPoint::new(0., 72.), NSSize::new(1280., 690.));
        let bar = NSRect::new(NSPoint::new(60., 88.), NSSize::new(WIDTH, MIN_HEIGHT));
        let results = frame(screen, Some(bar), Layout::Launcher, 240.);
        assert_eq!(results.origin, NSPoint::new(60., 72.));
    }
}
