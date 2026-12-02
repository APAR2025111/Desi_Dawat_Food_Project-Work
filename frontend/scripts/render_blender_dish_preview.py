import bpy
import os
import sys
from mathutils import Vector


def arguments():
    args = sys.argv
    if "--" not in args:
        raise RuntimeError("Expected -- model-project preview-image")
    user_args = args[args.index("--") + 1 :]
    if len(user_args) != 2:
        raise RuntimeError("Expected -- model-project preview-image")
    return user_args


project_path, output_path = arguments()
project_path = os.path.abspath(project_path)
output_path = os.path.abspath(output_path)
bpy.ops.wm.open_mainfile(filepath=project_path)
root = bpy.data.objects.get("Chole 3D dish")
if root is None:
    raise RuntimeError("Chole model was not found in the Blender project")
visible_objects = {root, *root.children_recursive}
for obj in bpy.context.scene.objects:
    obj.hide_render = obj not in visible_objects

scene = bpy.context.scene
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1200
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
scene.render.filepath = output_path
scene.world.color = (0.72, 0.68, 0.62)

camera_data = bpy.data.cameras.new("Preview camera")
camera = bpy.data.objects.new("Preview camera", camera_data)
scene.collection.objects.link(camera)
camera.location = (1.45, -1.2, 2.8)
camera.rotation_euler = (Vector((0, 0, -0.02)) - camera.location).to_track_quat("-Z", "Y").to_euler()
camera_data.type = "ORTHO"
camera_data.ortho_scale = 1.65
scene.camera = camera

def add_area(name, location, power, size, color):
    light_data = bpy.data.lights.new(name, "AREA")
    light_data.energy = power
    light_data.shape = "DISK"
    light_data.size = size
    light_data.color = color
    light = bpy.data.objects.new(name, light_data)
    scene.collection.objects.link(light)
    light.location = location
    light.rotation_euler = (Vector((0, 0, 0)) - light.location).to_track_quat("-Z", "Y").to_euler()

add_area("Large warm key", (-2.0, -1.2, 3.8), 450, 3.2, (1.0, 0.91, 0.79))
add_area("Soft fill", (2.5, 1.4, 2.4), 260, 2.8, (0.80, 0.88, 1.0))

bpy.ops.mesh.primitive_plane_add(size=200, location=(0, 0, -0.145))
ground = bpy.context.object
ground.name = "Preview ground"
ground_mat = bpy.data.materials.new("Warm cream studio surface")
ground_mat.diffuse_color = (0.84, 0.77, 0.67, 1)
ground_mat.use_nodes = True
ground_mat.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = ground_mat.diffuse_color
ground_mat.node_tree.nodes.get("Principled BSDF").inputs["Roughness"].default_value = 0.82
ground.data.materials.append(ground_mat)

scene.render.image_settings.color_mode = "RGBA"
scene.view_settings.view_transform = "AgX"
bpy.ops.render.render(write_still=True)
