FROM nginx:alpine

# Copy static web app, web documentation, assets & Word doc into nginx webroot
COPY index.html docs.html DMTA_Generator_Materials_Science_Documentation.docx /usr/share/nginx/html/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/
COPY vendor/ /usr/share/nginx/html/vendor/
COPY assets/ /usr/share/nginx/html/assets/

EXPOSE 80
