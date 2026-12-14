import Cairo from 'cairo';
import {conditions,landscape,precipitation} from './sky.js';
import GLib from 'gi://GLib';
import Gio from 'gi://Gio';
import St from 'gi://St';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Meter,read,dashboard,waves,birds} from './scene.js';

export default class Summit extends Extension {
    enable() {
        this._cache=GLib.build_filenamev([GLib.get_user_cache_dir(),'summit-live.json']);
        this._meter=new Meter();
        this._meters=this._meter.sample();
        this._stats=JSON.parse(read(this.path+'/stats.json'));
        try {
            const cached=JSON.parse(read(this._cache));
            if(cached.calendar) this._stats=cached;
        } catch { /* Use the bundled snapshot until the first successful fetch. */ }
        this._city=JSON.parse(read(this.path+'/city.json'));
        this._art=Cairo.ImageSurface.createFromPNG(this.path+'/ridges.png');
        this._weatherCache=GLib.build_filenamev([GLib.get_user_cache_dir(),'summit-weather.json']);
        this._weather=null;
        try { this._weather=JSON.parse(read(this._weatherCache)); } catch {}
        this._solar();
        this._layout=Main.layoutManager;
        this._signal=this._layout.connect('monitors-changed',()=>this._build());
        this._build();
        this._forecast();
        this._weatherTimer=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,1200,()=>{
            this._forecast();
            return GLib.SOURCE_CONTINUE;
        });
        this._clock=GLib.timeout_add(GLib.PRIORITY_DEFAULT,1000,()=>{
            if(Math.floor(Date.now()/60000)!==this._minute)this._solar();
            this._meters=this._meter.sample();
            this._panel?.queue_repaint();
            return GLib.SOURCE_CONTINUE;
        });
        this._motion=GLib.timeout_add(GLib.PRIORITY_LOW,66,()=>{
            if(this._root?.mapped && !Main.sessionMode.isLocked &&
               !this._layout.primaryMonitor?.inFullscreen && St.Settings.get().enable_animations) {
                this._sky?.queue_repaint();
                this._flock?.queue_repaint();
            }
            return GLib.SOURCE_CONTINUE;
        });
        this._refresh();
        this._sync=GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT,21600,()=>{
            this._refresh();
            return GLib.SOURCE_CONTINUE;
        });
    }

    _solar(){
        this._minute=Math.floor(Date.now()/60000);
        this._state=conditions(GLib.DateTime.new_now_local(),this._city,this._weather);
        this._land?.queue_repaint();
        this._flock?.queue_repaint();
        this._panel?.queue_repaint();
    }

    _forecast(){
        if(this._fetch)return;
        try {
            const proc=Gio.Subprocess.new(['/usr/bin/python3',this.path+'/weather.py'],
                Gio.SubprocessFlags.STDOUT_PIPE|Gio.SubprocessFlags.STDERR_SILENCE);
            this._fetch=proc;
            proc.communicate_utf8_async(null,null,(request,res)=>{
                try {
                    const [,text]=request.communicate_utf8_finish(res);
                    if(this._fetch!==request || !request.get_successful())return;
                    this._weather=JSON.parse(text);
                    this._solar();
                    GLib.file_set_contents(this._weatherCache,text);
                } catch(e){console.warn('Summit: weather unavailable',e);}
                finally {if(this._fetch===request)this._fetch=null;}
            });
        } catch(e){console.warn('Summit: weather refresh unavailable',e);}
    }

    _refresh() {
        if(this._request)return;
        try {
            const request=Gio.Subprocess.new(['/usr/bin/python3',this.path+'/refresh.py'],
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE);
            this._request=request;
            request.communicate_utf8_async(null,null,(proc,res)=>{
                try {
                    const [,text]=proc.communicate_utf8_finish(res);
                    if(this._request!==proc || !proc.get_successful())return;
                    const data=JSON.parse(text);
                    if(!data.calendar)return;
                    this._stats=data;
                    GLib.file_set_contents(this._cache,text);
                } catch(e) {console.warn('Summit: keeping cached GitHub data',e);}
                finally {if(this._request===proc)this._request=null;}
            });
        } catch(e){console.warn('Summit: GitHub refresh unavailable',e);}
    }

    _build() {
        this._root?.destroy();
        this._land=this._root=this._panel=this._sky=this._flock=null;
        const m=this._layout.primaryMonitor;
        if(!m)return;
        this._root=new St.Widget({reactive:false,clip_to_allocation:true});
        this._root.set_position(m.x,m.y);
        this._root.set_size(m.width,m.height);
        this._layout._backgroundGroup.add_child(this._root);
        const scale=Math.max(m.width/3840,m.height/2160);
        const dx=(m.width-3840*scale)/2, dy=(m.height-2160*scale)/2;
        const area=(x,y,w,h,paint)=>{
            const a=new St.DrawingArea({reactive:false});
            a.set_position(Math.round(x),Math.round(y));
            a.set_size(Math.ceil(w),Math.ceil(h));
            a.connect('repaint',widget=>{
                const c=widget.get_context();
                try {
                    paint(c,GLib.get_monotonic_time()%12000000/12000000*Math.PI*2);
                } finally {c.$dispose();}
            });
            this._root.add_child(a);
            return a;
        };
        this._land=area(0,0,m.width,m.height,c=>{
            c.translate(dx,dy);
            c.scale(scale,scale);
            landscape(c,this._state,this._art);
        });
        this._sky=area(0,0,m.width,m.height/6,c=>{
            c.scale(m.width/3840,m.height/2160);
            waves(c,GLib.get_monotonic_time()%12000000/12000000*Math.PI*2);
        });
        this._flock=area(dx+1980*scale,dy,1860*scale,1680*scale,(c,t)=>{
            c.scale(scale,scale);
            if(this._state.night<.6&&!this._state.storm) {
                c.save();c.translate(-1980,0);birds(c,t);c.restore();
            }
            precipitation(c,this._state,t);
        });
        const s=Math.min(m.width/3840,m.height/2160);
        this._panel=area(m.width*.072,m.height*.151-98*s,1320*s,1088*s,c=>{
            c.scale(s,s);
            c.translate(-276,-228);
            dashboard(c,GLib.DateTime.new_now_local(),this._meters,this._stats,this._state);
        });
    }

    disable() {
        for(const id of [this._motion,this._clock,this._sync,this._weatherTimer])if(id)GLib.Source.remove(id);
        this._fetch?.force_exit();
        this._fetch=null;
        this._art=null;
        this._request?.force_exit();
        this._request=null;
        this._layout.disconnect(this._signal);
        this._root?.destroy();
        this._land=this._root=this._panel=this._sky=this._flock=this._layout=null;
    }
}
