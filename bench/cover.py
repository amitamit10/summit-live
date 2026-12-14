import gi

gi.require_version("Gtk", "4.0")
from gi.repository import Gtk


def activate(app):
    w = Gtk.ApplicationWindow(application=app, title="Summit cover")
    w.maximize()
    w.present()


app = Gtk.Application(application_id="local.summit.Cover")
app.connect("activate", activate)
app.run(None)
