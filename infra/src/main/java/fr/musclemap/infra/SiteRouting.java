package fr.musclemap.infra;

/**
 * The CloudFront function in front of the site: a path that is not a file, like /demo/exercises, gets the app's
 * page, which routes it.
 */
public final class SiteRouting {

    public static final String CODE = """
            function handler(event) {
              var request = event.request;
              var lastSegment = request.uri.split('/').pop();
              if (lastSegment.indexOf('.') === -1) {
                request.uri = '/index.html';
              }
              return request;
            }
            """;

    private SiteRouting() {
    }

}
