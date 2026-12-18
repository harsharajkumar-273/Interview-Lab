package lab;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.nio.file.Path;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.transaction.annotation.Transactional;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:contracts")
@AutoConfigureMockMvc(printOnlyOnFailure = false)
@Transactional
class ApiContractTest {
    @Autowired MockMvc mvc;

    static Stream<Arguments> publicCases() throws Exception {
        JsonNode cases = new ObjectMapper().readTree(Path.of("tests/public.json").toFile());
        return StreamSupport.stream(cases.spliterator(), false)
            .filter(row -> row.path("input").has("requests"))
            .map(row -> Arguments.of(row.get("name").asText(),
                                    row.get("input").get("requests"), row.get("expected")));
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("publicCases")
    void followsContract(String name, JsonNode steps, JsonNode expected) throws Exception {
        for (int i = 0; i < steps.size(); i++) {
            JsonNode step = steps.get(i);
            String url = step.get("path").asText();
            var request = step.has("body")
                ? post(url).contentType("application/json").content(step.get("body").toString())
                : get(url);
            JsonNode response = expected.get(i);
            mvc.perform(request)
                .andExpect(status().is(response.get("status").asInt()))
                .andExpect(content().json(response.get("body").toString()));
        }
    }
}
