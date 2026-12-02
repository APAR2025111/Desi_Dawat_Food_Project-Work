import bpy
import json
import math
import os
import sys
from pathlib import Path


def arguments():
    args = sys.argv
    if "--" not in args:
        raise RuntimeError("Expected -- source-images output-directory")
    user_args = args[args.index("--") + 1 :]
    if len(user_args) != 2:
        raise RuntimeError("Expected -- source-images output-directory")
    return Path(user_args[0]), Path(user_args[1])


def color_is_white(pixels, pixel):
    index = pixel * 4
    red, green, blue = pixels[index : index + 3]
    return min(red, green, blue) > 0.95 and max(red, green, blue) - min(red, green, blue) < 0.09


def pixels_top_left(image):
    width, height = image.size
    raw = list(image.pixels[:])
    stride = width * 4
    return [value for y in range(height - 1, -1, -1) for value in raw[y * stride : (y + 1) * stride]]


def crop_dish(image):
    resize_ratio = min(1.0, 384 / max(image.size[0], image.size[1]))
    if resize_ratio < 1:
        image.scale(max(1, round(image.size[0] * resize_ratio)), max(1, round(image.size[1] * resize_ratio)))
    width, height = image.size
    pixels = pixels_top_left(image)
    count = width * height
    background = bytearray(count)
    queue = [0] * count
    head = 0
    tail = 0

    def add_background(pixel):
        nonlocal tail
        if background[pixel] or not color_is_white(pixels, pixel):
            return
        background[pixel] = 1
        queue[tail] = pixel
        tail += 1

    for x in range(width):
        add_background(x)
        add_background((height - 1) * width + x)
    for y in range(1, height - 1):
        add_background(y * width)
        add_background(y * width + width - 1)
    while head < tail:
        pixel = queue[head]
        head += 1
        x = pixel % width
        y = pixel // width
        if x:
            add_background(pixel - 1)
        if x + 1 < width:
            add_background(pixel + 1)
        if y:
            add_background(pixel - width)
        if y + 1 < height:
            add_background(pixel + width)

    visited = bytearray(count)
    best = []
    bounds = None
    for pixel in range(count):
        if background[pixel] or visited[pixel] or color_is_white(pixels, pixel):
            continue
        queue[0] = pixel
        head = 0
        tail = 1
        visited[pixel] = 1
        component = []
        min_x = width
        min_y = height
        max_x = 0
        max_y = 0
        while head < tail:
            current = queue[head]
            head += 1
            component.append(current)
            x = current % width
            y = current // width
            min_x = min(min_x, x)
            max_x = max(max_x, x)
            min_y = min(min_y, y)
            max_y = max(max_y, y)
            neighbors = (current - 1, current + 1, current - width, current + width)
            for direction, neighbor in enumerate(neighbors):
                if neighbor < 0 or neighbor >= count or visited[neighbor] or background[neighbor]:
                    continue
                neighbor_x = neighbor % width
                if direction == 0 and neighbor_x == width - 1:
                    continue
                if direction == 1 and neighbor_x == 0:
                    continue
                if color_is_white(pixels, neighbor):
                    continue
                visited[neighbor] = 1
                queue[tail] = neighbor
                tail += 1
        if len(component) > len(best):
            best = component
            bounds = (min_x, min_y, max_x, max_y)

    if not bounds or len(best) < count * 0.01:
        raise RuntimeError(f"Could not isolate the dish in {image.name}")
    min_x, min_y, max_x, max_y = bounds
    padding = max(3, int(min(max_x - min_x, max_y - min_y) * 0.02))
    left = max(0, min_x - padding)
    top = max(0, min_y - padding)
    right = min(width - 1, max_x + padding)
    bottom = min(height - 1, max_y + padding)
    crop_width = right - left + 1
    crop_height = bottom - top + 1
    accepted = set(best)
    cropped_pixels = []
    for y in range(top, bottom + 1):
        for x in range(left, right + 1):
            source_pixel = y * width + x
            source_index = source_pixel * 4
            cropped_pixels.extend(pixels[source_index : source_index + 3])
            cropped_pixels.append(1.0 if source_pixel in accepted else 0.0)

    cutout = bpy.data.images.new(f"{image.name} cutout", width=crop_width, height=crop_height, alpha=True)
    stride = crop_width * 4
    bottom_up_pixels = [value for y in range(crop_height - 1, -1, -1) for value in cropped_pixels[y * stride : (y + 1) * stride]]
    cutout.pixels.foreach_set(bottom_up_pixels)
    cutout.pack()

    edge_luminance = []
    for pixel in best:
        x = pixel % width
        y = pixel // width
        if x not in (min_x, max_x) and y not in (min_y, max_y):
            continue
        index = pixel * 4
        red, green, blue = pixels[index : index + 3]
        edge_luminance.append(red * 0.2126 + green * 0.7152 + blue * 0.0722)
    average = sum(edge_luminance) / max(1, len(edge_luminance))
    variance = sum((value - average) ** 2 for value in edge_luminance) / max(1, len(edge_luminance))
    return cutout, crop_width, crop_height, len(best), max(0.06, min(0.45, variance * 7.0))


def create_dish_model(source, output_dir):
    collection = bpy.data.collections.new(f"Dish · {source.stem}")
    bpy.context.scene.collection.children.link(collection)
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[collection.name]

    image = bpy.data.images.load(str(source), check_existing=False)
    cutout, width, height, foreground_size, metalness = crop_dish(image)
    bpy.data.images.remove(image)
    aspect = width / height
    columns = 256
    rows = max(96, min(288, round(columns / aspect)))
    source_pixels = pixels_top_left(cutout)
    photo_vertices = []
    photo_uvs = []
    photo_faces = []
    bottom_vertices = []
    bottom_faces = []
    cell_visible = bytearray(columns * rows)

    def pixel_at(u, v):
        x = max(0, min(width - 1, round(u * (width - 1))))
        y = max(0, min(height - 1, round(v * (height - 1))))
        return (y * width + x) * 4

    for row in range(rows + 1):
        v = row / rows
        for column in range(columns + 1):
            u = column / columns
            idx = pixel_at(u, v)
            alpha = source_pixels[idx + 3]
            gentle_dish_curve = 0.006 * max(0.0, 1.0 - ((u - 0.5) * 2) ** 2 - ((v - 0.5) * 2) ** 2)
            photo_vertices.append((u - 0.5, (0.5 - v) / aspect, 0.015 + gentle_dish_curve if alpha > 0.04 else -0.01))
            photo_uvs.append((u, 1 - v))

    def vertex(row, column):
        return row * (columns + 1) + column

    for row in range(rows):
        for column in range(columns):
            u = (column + 0.5) / columns
            v = (row + 0.5) / rows
            alpha = source_pixels[pixel_at(u, v) + 3]
            if alpha < 0.5:
                continue
            cell = row * columns + column
            cell_visible[cell] = 1
            tl = vertex(row, column)
            tr = vertex(row, column + 1)
            bl = vertex(row + 1, column)
            br = vertex(row + 1, column + 1)
            photo_faces.append((tl, bl, br, tr))
            base = len(bottom_vertices)
            corners = ((row, column), (row, column + 1), (row + 1, column), (row + 1, column + 1))
            for corner_row, corner_column in corners:
                v_back = corner_row / rows
                u_back = corner_column / columns
                bottom_vertices.append(((u_back - 0.5) * 0.9, ((0.5 - v_back) / aspect) * 0.9, -0.13))
            bottom_faces.append((base, base + 1, base + 3, base + 2))

    top_side_vertices = []
    side_faces = []
    side_vertex_indices = {}

    def side_vertex(point):
        key = tuple(round(value, 6) for value in point)
        if key not in side_vertex_indices:
            side_vertex_indices[key] = len(top_side_vertices)
            top_side_vertices.append(point)
        return side_vertex_indices[key]

    def visible(column, row):
        return 0 <= column < columns and 0 <= row < rows and cell_visible[row * columns + column]

    def add_wall(start_row, start_column, end_row, end_column):
        start_index = vertex(start_row, start_column)
        end_index = vertex(end_row, end_column)
        start = photo_vertices[start_index]
        end = photo_vertices[end_index]
        bottom_start = (start[0] * 0.9, start[1] * 0.9, -0.13)
        bottom_end = (end[0] * 0.9, end[1] * 0.9, -0.13)
        side_faces.append((side_vertex(start), side_vertex(end), side_vertex(bottom_end), side_vertex(bottom_start)))

    for row in range(rows):
        for column in range(columns):
            if not visible(column, row):
                continue
            if not visible(column, row - 1):
                add_wall(row, column, row, column + 1)
            if not visible(column + 1, row):
                add_wall(row, column + 1, row + 1, column + 1)
            if not visible(column, row + 1):
                add_wall(row + 1, column + 1, row + 1, column)
            if not visible(column - 1, row):
                add_wall(row + 1, column, row, column)

    material = bpy.data.materials.new("Original dish photo")
    material.use_nodes = True
    nodes = material.node_tree.nodes
    principled = nodes.get("Principled BSDF")
    principled.inputs["Roughness"].default_value = 0.72
    texture = nodes.new("ShaderNodeTexImage")
    texture.image = cutout
    texture.interpolation = "Linear"
    material.node_tree.links.new(texture.outputs["Color"], principled.inputs["Base Color"])
    material.node_tree.links.new(texture.outputs["Alpha"], principled.inputs["Alpha"])

    foil = bpy.data.materials.new("Inferred container underside")
    foil.diffuse_color = (0.68, 0.66, 0.62, 1)
    foil.use_nodes = True
    foil_bsdf = foil.node_tree.nodes.get("Principled BSDF")
    foil_bsdf.inputs["Base Color"].default_value = foil.diffuse_color
    foil_bsdf.inputs["Metallic"].default_value = metalness
    foil_bsdf.inputs["Roughness"].default_value = 0.42 if metalness < 0.2 else 0.34

    def make_mesh(name, vertices, faces, mat):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(vertices, [], faces)
        mesh.materials.append(mat)
        mesh.update()
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        return obj

    top = make_mesh(f"{source.stem} photo surface", photo_vertices, photo_faces, material)
    uv_layer = top.data.uv_layers.new(name="Dish photo UV")
    for polygon in top.data.polygons:
        for loop_index in polygon.loop_indices:
            vertex_index = top.data.loops[loop_index].vertex_index
            uv_layer.data[loop_index].uv = photo_uvs[vertex_index]
    top.data.polygons.foreach_set("use_smooth", [True] * len(top.data.polygons))

    walls = make_mesh(f"{source.stem} modeled container sides", top_side_vertices, side_faces, foil)
    walls.data.polygons.foreach_set("use_smooth", [True] * len(walls.data.polygons))
    underside = make_mesh(f"{source.stem} inferred underside", bottom_vertices, bottom_faces, foil)

    model = bpy.data.objects.new(f"{source.stem} 3D dish", None)
    bpy.context.collection.objects.link(model)
    for obj in (top, walls, underside):
        obj.parent = model
        obj.location = (0, 0, 0)
    model["source_photo"] = source.name
    model["dish_photo_preserved"] = True
    model["hidden_container_geometry"] = "Inferred from visible tray or plate rim"

    bpy.ops.object.select_all(action="DESELECT")
    for obj in collection.objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = model
    output_dir.mkdir(parents=True, exist_ok=True)
    export_path = output_dir / f"{source.stem}.glb"
    bpy.ops.export_scene.gltf(filepath=str(export_path), export_format="GLB", use_selection=True,
                              export_image_format="AUTO", export_texcoords=True,
                              export_normals=True, export_materials="EXPORT",
                              export_apply=True, export_animations=False,
                              export_draco_mesh_compression_enable=True,
                              export_draco_mesh_compression_level=6)

    return export_path, cutout


def main():
    images_dir, output_dir = arguments()
    images_dir = images_dir.resolve()
    output_dir = output_dir.resolve()
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.object.delete(use_global=False)
    source_images = sorted(images_dir.glob("*.webp"))
    if not source_images:
        raise RuntimeError(f"No dish photos found in {images_dir}")
    manifest = []
    for source in source_images:
        if source.stem.lower() in {"top_image", "logo"}:
            continue
        path, cutout = create_dish_model(source, output_dir)
        print(f"Created {path.name} ({path.stat().st_size:,} bytes)", flush=True)
        manifest.append({"photo": source.name, "model": path.name, "photoPreserved": True})
    (output_dir / "manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    source_project_dir = images_dir.parent.parent / "3d-source"
    source_project_dir.mkdir(parents=True, exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(source_project_dir / "desi-dawat-dish-models.blend"))
    print(f"Exported {len(manifest)} Blender dish models", flush=True)


if __name__ == "__main__":
    main()
