FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql
COPY banco/ /var/www/banco/
COPY public/ /var/www/html/
RUN echo 'DirectoryIndex index.php index.html' > /etc/apache2/conf-enabled/nexo.conf
CMD ["sh", "-c", "sed -i \"s/^Listen 80$/Listen ${PORT:-80}/\" /etc/apache2/ports.conf && sed -i \"s/:80>/:${PORT:-80}>/\" /etc/apache2/sites-available/000-default.conf && exec apache2-foreground"]
