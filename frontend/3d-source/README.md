# Blender dish preview assets

The editable Blender project is `desi-dawat-dish-models.blend`. Runtime models are exported to `public/models/dishes/` as compressed glTF binary (`.glb`) files and are loaded only when a customer hovers over a dish.

Each model keeps the dish's own menu photo as its front texture, derives a cutout and shallow surface relief from that photo, and adds container side walls plus an inferred underside. The visible rim guides the underside finish. Hidden geometry is an approximation because the source assets are single-view photos.

To rebuild the models after replacing or adding `.webp` dish photos in `public/images/`, run `npm run build:food-models` from the `frontend` folder. This uses the installed Windows Blender application and Draco compression; the generated compressed models are typically about 175–240 KB each.
