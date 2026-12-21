// Passive acoustic coupon. Inspect assembly or export one part at a time.
// Units: mm. The reeds are cut from spring steel, never printed.
include <tuning.scad>
id = 0;            // [0:103]
part = "assembly"; // [assembly,base,cap,exploded,pilot]
$fn = 48;
size = 18;
tip = 14;
thickness = 0.15;
width = 1.4;
pitch = 2.8;
body_h = 5;
cap_h = 2.4;
function center(i) = 4.8 + i*pitch;
assert(id >= 0 && id < len(tuning) && id == floor(id));
assert(len(tuning) == 104);

module drill(h) {
    for (y=[2,16]) translate([2.5,y,-0.01]) cylinder(h=h+0.02,d=2.3);
}
// The mirrored stepped jaws support every reed up to its own root.
module jaw(k,h) {
    union() {
        cube([4.6,size,h]);
        for (i = [0:3]) translate([0,center(i)-1.15,0])
            cube([tip-tuning[k][i],2.3,h]);
    }
}
module base(k) {
    difference() {
        union() {
            cube([size,size,2]);
            jaw(k,body_h);
        }
        drill(body_h);
    }
}
module cap(k) {
    difference() {
        jaw(k,cap_h);
        drill(cap_h);
    }
}
module assemble(k, gap=0) {
    color("#ACC8C6") base(k);
    for (i = [0:3]) color(["#24AF95","#E5A345","#8462CB","#937AD4"][i])
        translate([1,center(i)-width/2,body_h+gap])
            cube([tip-1,width,thickness]);
    color("#386D78") translate([0,0,body_h+thickness+2*gap]) cap(k);
}
if (part=="assembly") assemble(id);
else if (part=="base") base(id);
else if (part=="cap") cap(id);
else if (part=="exploded") assemble(id,4);
else if (part=="pilot") {
    for (i=[0:3]) translate([19.05*(i%2),19.05*floor(i/2),0]) assemble([0,1,13,14][i]);
} else assert(false, "Unknown part");
