-- Private compositor for tests, screenshots and benchmarks (scripts/stage). Never the user's desktop.
hl.monitor({ output = "", mode = "1600x1000@60", position = "0x0", scale = 1 })
hl.config({
    animations = { enabled = false },
    decoration = { rounding = 0, blur = { enabled = false }, shadow = { enabled = false } },
    general = { gaps_in = 0, gaps_out = 0, border_size = 0 },
    misc = {
        disable_hyprland_logo = true, disable_splash_rendering = true, force_default_wallpaper = 0,
        background_color = 0xff2a2320,
    },
    input = { follow_mouse = 1 },
})
hl.window_rule({ name = "own-size", match = { class = ".*" }, float = true, center = true })
